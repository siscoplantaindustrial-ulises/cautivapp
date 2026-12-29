import { v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader, DatabaseWriter } from "../_generated/server";
import { allocate } from "./allocate";
import { accessError } from "./errors";
import { largoVisible } from "./texto";

/**
 * pago-por-items S2 S3 S4 S8 (L4): the people of a table session are labels, not accounts, and the
 * bill is grouped by them. Low level: it knows nothing of payments (`cuenta.ts` imports it).
 */

export const NOMBRE_MAX = 30;
/** Per session; same value as pagosMesa PARTES_MAX (not imported: pagosMesa depends on the bill, which depends on this file). */
export const PERSONAS_MAX = 30;

export const PERSONAS_MSG = {
  vacio: "El nombre no puede estar vacío.",
  largo: `El nombre tiene hasta ${NOMBRE_MAX} caracteres.`,
  tope: `La mesa ya tiene el máximo de ${PERSONAS_MAX} personas.`,
  /** pago-por-items S12: no more names than comensales; whoever is adding asks for the comensales to be raised. */
  topeComensales: (comensales: number) =>
    `Ya hay tantos nombres como comensales (${comensales}): pedí que se suba la cantidad de comensales de la mesa.`,
  repetido: "Ya hay alguien con ese nombre en la mesa.",
  persona: "Esa persona no es de esta mesa.",
  anulado: "Ese ítem está anulado: no se le puede asignar a nadie.",
  pagado: "Ese ítem ya está pagado, total o parcialmente: no se puede cambiar a quién se le asigna.",
  enPago: "Ese ítem tiene un pago en curso: no se puede cambiar a quién se le asigna.",
} as const;

/** "A nombre de": an existing person of the session, or a name (created when the session has none like it). */
export const personaRef = v.union(v.object({ id: v.id("sessionPersons") }), v.object({ nombre: v.string() }));
export type PersonaRef = typeof personaRef.type;

/** S2: trimmed, not empty, at most 30 characters. */
export function nombreValido(raw: string): string {
  const nombre = raw.trim();
  if (nombre === "") throw accessError("INVALID_INPUT", PERSONAS_MSG.vacio);
  if (largoVisible(nombre) > NOMBRE_MAX) throw accessError("INVALID_INPUT", PERSONAS_MSG.largo);
  return nombre;
}

/** The people of a session in the stable order of their creation (the split order). */
export function personasDeSesion(db: DatabaseReader, sessionId: Id<"tableSessions">) {
  return db
    .query("sessionPersons")
    .withIndex("by_session", (q) => q.eq("sessionId", sessionId))
    .collect();
}

const porNombre = (db: DatabaseReader, sessionId: Id<"tableSessions">, nombre: string) =>
  db
    .query("sessionPersons")
    .withIndex("by_session_nombre", (q) => q.eq("sessionId", sessionId).eq("nombreClave", nombre.toLowerCase()))
    .first();

/** Creates a person; a name already taken in the session (ignoring case) is a CONFLICT, and so are more names than comensales (S12). */
export async function crearPersona(ctx: { db: DatabaseWriter }, sessionId: Id<"tableSessions">, raw: string): Promise<Id<"sessionPersons">> {
  const nombre = nombreValido(raw);
  if ((await porNombre(ctx.db, sessionId, nombre)) !== null) throw accessError("CONFLICT", PERSONAS_MSG.repetido);
  const sesion = await ctx.db.get(sessionId);
  if (sesion === null) throw accessError("NOT_FOUND");
  const cuantas = (await personasDeSesion(ctx.db, sessionId)).length;
  if (cuantas >= PERSONAS_MAX) throw accessError("CONFLICT", PERSONAS_MSG.tope);
  if (sesion.comensales !== undefined && cuantas >= sesion.comensales) throw accessError("CONFLICT", PERSONAS_MSG.topeComensales(sesion.comensales));
  return ctx.db.insert("sessionPersons", { sessionId, nombre, nombreClave: nombre.toLowerCase(), creadoEn: Date.now() });
}

/** The person must belong to the session. */
export async function personaDeSesion(db: DatabaseReader, sessionId: Id<"tableSessions">, id: Id<"sessionPersons">): Promise<Doc<"sessionPersons">> {
  const p = await db.get(id);
  if (p === null || p.sessionId !== sessionId) throw accessError("INVALID_INPUT", PERSONAS_MSG.persona);
  return p;
}

/** "A nombre de" of a comanda: an id of the session, or a name (reused when it exists, else created). */
export async function resolverPersona(ctx: { db: DatabaseWriter }, sessionId: Id<"tableSessions">, ref: PersonaRef): Promise<Id<"sessionPersons">> {
  if ("id" in ref) return (await personaDeSesion(ctx.db, sessionId, ref.id))._id;
  const existente = await porNombre(ctx.db, sessionId, nombreValido(ref.nombre));
  return existente !== null ? existente._id : crearPersona(ctx, sessionId, ref.nombre);
}

export type ItemReparto<I extends string = string> = {
  itemId: I;
  nombre: string;
  opciones: string[];
  cantidad: number;
  /** After its discount; 0 = bonificado (S8). */
  neto: number;
  personaIds: readonly string[];
  /** Fully paid: item-level coverage complete, or its order covered by the table payments. */
  pagado: boolean;
  /** T2: part of it is reserved by a payment in course. */
  enProceso?: boolean;
  /** T2: what is still to pay of the item (net minus item-level coverage); defaults to the net. */
  restante?: number;
  /** T2: people whose own share of this item already has a payment (reserved or paid). */
  cubiertas?: readonly string[];
};
export type ItemDePersona<I extends string = string> = {
  itemId: I;
  nombre: string;
  opciones: string[];
  cantidad: number;
  /** This person's share, in cents. */
  monto: number;
  /** The item is split with other people (shared, or unassigned and split among all). */
  compartido: boolean;
  bonificado: boolean;
  pagado: boolean;
  enProceso: boolean;
  /** T2: what this person still owes of this item (0 when paid, reserved, or covered by their own payment). */
  falta: number;
};
export type Reparto<P extends string = string, I extends string = string> = {
  /** `falta`: what the person still owes, the sum of the `falta` of their items. */
  personas: { id: P; nombre: string; items: ItemDePersona<I>[]; subtotal: number; falta: number }[];
  sinAsignar: { itemId: I; nombre: string; opciones: string[]; cantidad: number; neto: number; bonificado: boolean; pagado: boolean; enProceso: boolean }[];
};

/**
 * S3 S4 S8: the bill grouped by person. An item assigned to people is split among them with
 * `allocate` over its net amount in the order of `personas`; an unassigned one is split equally
 * among all the people and is also listed in `sinAsignar`. The subtotals add up exactly to the net
 * of the items. A bonificado item (net 0) is flagged, shows 0 and adds to nobody; an unassigned
 * one is listed only in `sinAsignar`. `items` must be the live (not voided) items of the session.
 */
export function repartoPorPersona<P extends string, I extends string>(
  personas: readonly { id: P; nombre: string }[],
  items: readonly ItemReparto<I>[],
): Reparto<P, I> {
  const reparto: Reparto<P, I> = { personas: personas.map((p) => ({ id: p.id, nombre: p.nombre, items: [], subtotal: 0, falta: 0 })), sinAsignar: [] };
  const lugar = new Map(personas.map((p, i) => [p.id as string, i]));
  for (const it of items) {
    const bonificado = it.neto === 0;
    const enProceso = it.enProceso ?? false;
    const restante = it.restante ?? it.neto;
    const propias = [...new Set(it.personaIds)].filter((id) => lugar.has(id)).map((id) => lugar.get(id)!).sort((a, b) => a - b);
    const sinAsignar = propias.length === 0;
    if (sinAsignar) {
      reparto.sinAsignar.push({ itemId: it.itemId, nombre: it.nombre, opciones: it.opciones, cantidad: it.cantidad, neto: it.neto, bonificado, pagado: it.pagado, enProceso });
      if (bonificado) continue;
    }
    const destinos = sinAsignar ? personas.map((_, i) => i) : propias;
    if (destinos.length === 0) continue;
    const partes = allocate(it.neto, destinos.map(() => 1));
    destinos.forEach((d, k) => {
      const p = reparto.personas[d];
      // T2: a share is owed unless the item is paid or this person's own share already has a payment; never more than is left of the item.
      const falta = bonificado || it.pagado || (it.cubiertas ?? []).includes(p.id) ? 0 : Math.max(0, Math.min(partes[k], restante));
      p.items.push({
        itemId: it.itemId,
        nombre: it.nombre,
        opciones: it.opciones,
        cantidad: it.cantidad,
        monto: partes[k],
        compartido: destinos.length > 1,
        bonificado,
        pagado: it.pagado,
        enProceso,
        falta,
      });
      p.subtotal += partes[k];
      p.falta += falta;
    });
  }
  return reparto;
}
