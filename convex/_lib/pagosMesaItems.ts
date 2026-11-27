import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader, DatabaseWriter } from "../_generated/server";
import { allocate } from "./allocate";
import { cuentaDetallada, type EstadoItem } from "./cuenta";
import { accessError } from "./errors";
import { mcd, UNIDAD } from "./pagosSesion";
import { PERSONAS_MSG, personaDeSesion } from "./personas";

/**
 * pago-por-items T2 (ADR-011, S5-S8): the two new forms of a table payment, by person and by items and fractions, and the
 * item-level coverage behind them. The quote only reads; `registrarCobertura` writes the rows next to the balance hold, and the
 * hold lifecycle (`consumirReserva`, `liberarReserva`, annulment) moves them: reservada → pagada | liberada.
 *
 * Amounts (R2): an item has `UNIDAD` units; a fraction takes the next units after those already active (reserved or paid).
 * Its amount is the difference of the cumulative share of the item's net (`allocate` over equal parts when the position is a
 * multiple of 1/q, q ≤ 30, so the quarters of $ 7.650 are 1.913 · 1.913 · 1.912 · 1.912, the same cents `porPersona` shows),
 * and the fraction that completes the item pays exactly what is left of it, so the shares of an item always add up to its net.
 * This file knows nothing of `pagosMesa.ts` (that one calls it): the errors here are its own.
 */

export const ITEMS_MSG = {
  vacio: "Elegí al menos un ítem.",
  fraccion: "La fracción tiene que ser un ítem entero o de 1/2 a 1/10.",
  repetido: "Cada ítem puede aparecer una sola vez en la selección.",
  ajeno: "Ese ítem no es de esta mesa.",
  bonificado: "Ese ítem está bonificado: no se paga.",
  tomados: "Alguien más ya eligió o pagó algunos de esos ítems. Sacalos de la selección y volvé a probar.",
  sinPersona: "Elegí a quién le querés pagar.",
  nadaPendiente: "Esa persona no tiene nada pendiente de pago.",
  monto: "Lo que elegiste no tiene un monto para pagar.",
} as const;

export const formaValidator = v.union(v.literal("todo"), v.literal("partes"), v.literal("monto"), v.literal("persona"), v.literal("items"));
export const seleccionValidator = v.array(v.object({ itemId: v.id("orderItems"), numerador: v.number(), denominador: v.number() }));
/** The detail of the new forms, next to `forma`, `monto` and `propina` in every function that accepts a form. */
export const detalleFormaArgs = { personaId: v.optional(v.id("sessionPersons")), seleccion: v.optional(seleccionValidator) };

export type Seleccion = { itemId: Id<"orderItems">; numerador: number; denominador: number };
export type DetalleForma = { personaId?: Id<"sessionPersons">; seleccion?: Seleccion[] };

/** What a payment covers of one item. `monto` in cents; `unidades` of `UNIDAD`. */
export type LineaCobertura = {
  itemId: Id<"orderItems">;
  personaId?: Id<"sessionPersons">;
  numerador: number;
  denominador: number;
  unidades: number;
  monto: number;
};

/** CONFLICT that lists the taken item ids (§9): the UI warns and removes them from the selection. */
const conflictoItems = (itemIds: Id<"orderItems">[], message: string) => new ConvexError({ code: "CONFLICT", message, itemIds });

const fraccionValida = (n: number, d: number) =>
  Number.isInteger(n) && Number.isInteger(d) && (d === 1 ? n === 1 : d >= 2 && d <= 10 && n >= 1 && n <= d);

/** The share of `neto` that falls on the first `k` units: `allocate` prefix when k/UNIDAD has a denominator ≤ 30, else the largest remainder of [k, UNIDAD − k]. */
function acumulado(neto: number, k: number): number {
  if (k <= 0) return 0;
  if (k >= UNIDAD) return neto;
  const g = mcd(k, UNIDAD);
  const q = UNIDAD / g;
  if (q <= 30) return allocate(neto, new Array<number>(q).fill(1)).slice(0, k / g).reduce((a, b) => a + b, 0);
  return allocate(neto, [k, UNIDAD - k])[0];
}

/**
 * The exact amount of `unidades` more units of an item, given the active coverage it already has. The fraction that completes
 * the item pays what is left. `tope`: the amount to charge (a person's share). `fr`: the fraction the payer picked: when the
 * item is covered up to a multiple of 1/d, the slice is the next n parts of `allocate(neto, d equal parts)`, so eight 1/8 pay
 * exactly the eight parts of allocate; any other position is the difference of the cumulative shares.
 */
function montoDelTramo(e: EstadoItem, unidades: number, tope?: number, fr?: { n: number; d: number }): number {
  const desde = e.pagadoU + e.reservadoU;
  const resto = Math.max(0, e.neto - e.pagadoM - e.reservadoM);
  if (desde + unidades >= UNIDAD) return resto;
  if (tope !== undefined) return Math.min(resto, Math.max(0, tope));
  if (fr !== undefined && (desde * fr.d) % UNIDAD === 0) {
    const j = (desde * fr.d) / UNIDAD;
    const partes = allocate(e.neto, new Array<number>(fr.d).fill(1));
    return Math.min(resto, partes.slice(j, j + fr.n).reduce((a, b) => a + b, 0));
  }
  return Math.min(resto, Math.max(0, acumulado(e.neto, desde + unidades) - acumulado(e.neto, desde)));
}

/**
 * The lines (item, fraction, exact amount) of an items or persona selection, with every check. Rejected without writing:
 * a malformed selection or an item that is not of the table or is bonificado (INVALID_INPUT), and items already taken, paid,
 * voided or without enough units left (CONFLICT listing their ids). The caller applies the saldo (`recortarLineas`).
 */
export async function lineasDeForma(
  db: DatabaseReader,
  sessionId: Id<"tableSessions">,
  a: DetalleForma & { forma: "persona" | "items" },
): Promise<LineaCobertura[]> {
  const { cuenta, porItem } = await cuentaDetallada(db, sessionId);
  return a.forma === "items" ? lineasDeItems(db, sessionId, porItem, a.seleccion) : lineasDePersona(db, sessionId, cuenta.porPersona, porItem, a.personaId);
}

async function lineasDeItems(
  db: DatabaseReader,
  sessionId: Id<"tableSessions">,
  porItem: Map<Id<"orderItems">, EstadoItem>,
  seleccion: Seleccion[] | undefined,
): Promise<LineaCobertura[]> {
  if (seleccion === undefined || seleccion.length === 0) throw accessError("INVALID_INPUT", ITEMS_MSG.vacio);
  const vistos = new Set<string>();
  for (const s of seleccion) {
    if (!fraccionValida(s.numerador, s.denominador)) throw accessError("INVALID_INPUT", ITEMS_MSG.fraccion);
    if (vistos.has(s.itemId)) throw accessError("INVALID_INPUT", ITEMS_MSG.repetido);
    vistos.add(s.itemId);
  }
  const tomados: Id<"orderItems">[] = [];
  const lineas: LineaCobertura[] = [];
  for (const s of seleccion) {
    const e = porItem.get(s.itemId);
    if (e === undefined) {
      // Not live: a voided item of this table is "taken" (the UI removes it); anything else is not ours to talk about.
      const item = await db.get(s.itemId);
      const orden = item === null ? null : await db.get(item.orderId);
      if (orden?.sessionId !== sessionId) throw accessError("INVALID_INPUT", ITEMS_MSG.ajeno);
      tomados.push(s.itemId);
      continue;
    }
    if (e.neto <= 0) throw accessError("INVALID_INPUT", ITEMS_MSG.bonificado);
    const unidades = (s.numerador * UNIDAD) / s.denominador;
    if (e.pagado || e.pagadoU + e.reservadoU + unidades > UNIDAD) {
      tomados.push(s.itemId);
      continue;
    }
    lineas.push({ itemId: s.itemId, numerador: s.numerador, denominador: s.denominador, unidades, monto: montoDelTramo(e, unidades, undefined, { n: s.numerador, d: s.denominador }) });
  }
  if (tomados.length > 0) throw conflictoItems(tomados, ITEMS_MSG.tomados);
  return lineas;
}

/**
 * A person pays what they still owe: for each of their items, their `allocate` share from `porPersona` (the amount T1 shows),
 * which is 1/m of the item for an item shared by m people (or unassigned among m people). An item whose own share already has a
 * payment (reserved or paid), or that is paid, is skipped; if less than 1/m is left the person takes what is left.
 */
async function lineasDePersona(
  db: DatabaseReader,
  sessionId: Id<"tableSessions">,
  porPersona: Awaited<ReturnType<typeof cuentaDetallada>>["cuenta"]["porPersona"],
  porItem: Map<Id<"orderItems">, EstadoItem>,
  personaId: Id<"sessionPersons"> | undefined,
): Promise<LineaCobertura[]> {
  if (personaId === undefined) throw accessError("INVALID_INPUT", ITEMS_MSG.sinPersona);
  await personaDeSesion(db, sessionId, personaId);
  const propia = porPersona?.personas.find((p) => p.id === personaId);
  if (propia === undefined) throw accessError("INVALID_INPUT", PERSONAS_MSG.persona);
  const lineas: LineaCobertura[] = [];
  const cubiertos: Id<"orderItems">[] = [];
  for (const it of propia.items) {
    const e = porItem.get(it.itemId);
    if (e === undefined || it.bonificado || e.neto <= 0) continue;
    if (e.pagado || e.personas.includes(personaId)) {
      cubiertos.push(it.itemId);
      continue;
    }
    const m = porPersona!.personas.filter((p) => p.items.some((x) => x.itemId === it.itemId)).length;
    const libres = UNIDAD - e.pagadoU - e.reservadoU;
    if (libres <= 0) {
      cubiertos.push(it.itemId);
      continue;
    }
    const unidades = Math.min(UNIDAD / m, libres);
    // The share of the item the person owes; the one that completes the item pays what is left of it.
    const monto = montoDelTramo(e, unidades, it.monto);
    lineas.push({ itemId: it.itemId, personaId, numerador: 1, denominador: m, unidades, monto });
  }
  if (lineas.length === 0) throw conflictoItems(cubiertos, ITEMS_MSG.nadaPendiente);
  return lineas;
}

/** Saldo manda: the lines that fit in what the payment really charges, in order (the payment can be less than the selection). */
export function recortarLineas(lineas: LineaCobertura[], monto: number): LineaCobertura[] {
  let acum = 0;
  return lineas.filter((l) => {
    if (acum + l.monto > monto) return false;
    acum += l.monto;
    return true;
  });
}

/** The reservation of the lines, next to the hold that was just created. */
export async function registrarCobertura(ctx: { db: DatabaseWriter }, sessionId: Id<"tableSessions">, holdId: Id<"balanceHolds">, lineas: LineaCobertura[]) {
  const creadoEn = Date.now();
  for (const l of lineas) await ctx.db.insert("itemCoverage", { sessionId, holdId, ...l, estado: "reservada", creadoEn });
}

const deLaReserva = (db: DatabaseReader, holdId: Id<"balanceHolds">) => db.query("itemCoverage").withIndex("by_hold", (q) => q.eq("holdId", holdId)).collect();

/** The payment created for the hold: its coverage points to it too (refunds read it). */
export async function enlazarCobertura(ctx: { db: DatabaseWriter }, holdId: Id<"balanceHolds">, paymentId: Id<"payments">) {
  for (const c of await deLaReserva(ctx.db, holdId)) await ctx.db.patch(c._id, { paymentId });
}

/** `reservada` → `pagada`: the payment was approved. */
export async function pagarCobertura(ctx: { db: DatabaseWriter }, holdId: Id<"balanceHolds">) {
  const resueltaEn = Date.now();
  for (const c of await deLaReserva(ctx.db, holdId)) if (c.estado === "reservada") await ctx.db.patch(c._id, { estado: "pagada", resueltaEn });
}

/** Back to `liberada`: the payment failed, was cancelled or expired (`reservada`), or the approved payment was annulled (`pagada`). */
export async function liberarCobertura(ctx: { db: DatabaseWriter }, holdId: Id<"balanceHolds">, estados: readonly Doc<"itemCoverage">["estado"][] = ["reservada"]) {
  const resueltaEn = Date.now();
  for (const c of await deLaReserva(ctx.db, holdId)) if (estados.includes(c.estado)) await ctx.db.patch(c._id, { estado: "liberada", resueltaEn });
}
