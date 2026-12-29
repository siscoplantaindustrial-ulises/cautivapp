import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader, DatabaseWriter } from "../_generated/server";
import { allocate } from "./allocate";
import { cuentaDeSesion } from "./cuenta";
import { accessError } from "./errors";
import { MESAS_MSG } from "./mesas";
import { enlazarCobertura, liberarCobertura, type LineaCobertura, lineasDeForma, pagarCobertura, recortarLineas, registrarCobertura, type DetalleForma } from "./pagosMesaItems";
import { movimientosDeSesion, reservasActivas } from "./pagosSesion";

/**
 * pago-en-mesa T1 (ADR-010): the server side of paying a table. The quote (R1), the equal-parts
 * split (R2), the balance holds (R3 R4) and the guards. Every amount is whole cents, ARS.
 * T2 starts a Mercado Pago payment with `reservarPago`, consumes the hold on approval and checks
 * the real payment (ADR-004, R5) before `liberarReserva`; T3 registers manual payments the same way.
 */

/** S3 §6: participants of an equal-parts split. */
export const PARTES_MIN = 2;
export const PARTES_MAX = 30;

/** Default life of a hold before it may be looked at for release (R5: never freed by time alone). */
export const RESERVA_VENCE_MS = 15 * 60_000;

/** `$ 10.000,00` (es-AR), from cents. No Intl: it is not reliable in the Convex runtime. */
export function montoTexto(centavos: number): string {
  const abs = Math.abs(centavos);
  const enteros = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${centavos < 0 ? "-" : ""}$ ${enteros},${String(abs % 100).padStart(2, "0")}`;
}

export const PAGOS_MESA_MSG = {
  sinSaldo: "La mesa no tiene saldo disponible para pagar.",
  monto: "El monto tiene que ser mayor a cero.",
  superaSaldo: (disponible: number) => `El monto no puede superar el saldo disponible (${montoTexto(disponible)}).`,
  propinaNegativa: "La propina no puede ser negativa.",
  propinaInvalida: "La propina tiene que ser un monto válido.",
  propinaMax: "La propina no puede superar el 100 % del monto.",
  partes: `Los participantes tienen que ser entre ${PARTES_MIN} y ${PARTES_MAX}.`,
  /** pago-por-items S12: never more parts than the table's comensales. */
  partesComensales: (comensales: number) => `La mesa tiene ${comensales} comensales: se puede dividir en ${comensales} como máximo.`,
  sinDividir: "La mesa tiene 1 comensal: no se puede dividir.",
  divisionFija: "La mesa ya empezó a pagarse por partes: no se puede cambiar la división.",
  sinDivision: "La mesa no está dividida en partes.",
  partesAgotadas: "Ya se pagaron, o están en curso, todas las partes de la mesa.",
  descuento: "La mesa tiene un pago en curso: esperá a que se resuelva antes de modificar descuentos.",
  cierre: "La mesa tiene un pago en curso: esperá a que se resuelva antes de cerrarla.",
  saldoCambio: (monto: number) =>
    `El saldo cambió mientras elegías: ahora el monto es ${montoTexto(monto)}. Confirmalo para pagar.`,
} as const;

/** pago-por-items: `persona` ({personaId}) and `items` ({seleccion}) next to todo, partes and monto. */
export type FormaPago = DetalleForma & { forma: "todo" | "partes" | "monto" | "persona" | "items"; monto?: number; propina?: number };
export type Division = { partes: number; pagadas: number; enCurso: number; faltan: number };
export type Cotizacion = { monto: number; propina: number; total: number };
/** What a quote of any form says: the amount and, for persona / items, what it covers of each item. */
export type CotizacionForma = Cotizacion & {
  /** The coverage of the payment (empty for todo, partes, monto). */
  lineas: LineaCobertura[];
  /** The saldo disponible was lower than the selection: the payment charges the saldo and covers the lines that fit. */
  recortado: boolean;
};

const entero = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n);

/** S8: the tip is whole cents, from 0 up to 100 % of the monto; it is kept apart, never part of the saldo. */
export function validarPropina(propina: number | undefined, monto: number): number {
  if (propina === undefined) return 0;
  if (!entero(propina)) throw accessError("INVALID_INPUT", PAGOS_MESA_MSG.propinaInvalida);
  if (propina < 0) throw accessError("INVALID_INPUT", PAGOS_MESA_MSG.propinaNegativa);
  if (propina > monto) throw accessError("INVALID_INPUT", PAGOS_MESA_MSG.propinaMax);
  return propina;
}

/**
 * R1 R2 R3: the amount to charge, computed from what the server knows. `disponible` is the saldo
 * minus active holds. Equal parts: each part = allocate(disponible, partes que faltan tomar), so
 * $ 10.000 among 3 charges 3.333,34, then 3.333,33, then 3.333,33, and a new comanda is absorbed
 * by the parts that are left. Nothing is written.
 */
export function cotizarPago(i: FormaPago & { disponible: number; division: Division | null }): Cotizacion {
  if (i.forma === "persona" || i.forma === "items") throw accessError("INTERNAL");
  let monto: number;
  if (i.forma === "monto") {
    if (!entero(i.monto) || i.monto <= 0) throw accessError("INVALID_INPUT", PAGOS_MESA_MSG.monto);
    if (i.disponible <= 0) throw accessError("CONFLICT", PAGOS_MESA_MSG.sinSaldo);
    if (i.monto > i.disponible) throw accessError("INVALID_INPUT", PAGOS_MESA_MSG.superaSaldo(i.disponible));
    monto = i.monto;
  } else if (i.forma === "partes") {
    if (i.division === null) throw accessError("INVALID_INPUT", PAGOS_MESA_MSG.sinDivision);
    const libres = i.division.partes - i.division.pagadas - i.division.enCurso;
    if (libres <= 0) throw accessError("CONFLICT", PAGOS_MESA_MSG.partesAgotadas);
    if (i.disponible <= 0) throw accessError("CONFLICT", PAGOS_MESA_MSG.sinSaldo);
    monto = allocate(i.disponible, new Array<number>(libres).fill(1))[0];
  } else {
    if (i.disponible <= 0) throw accessError("CONFLICT", PAGOS_MESA_MSG.sinSaldo);
    monto = i.disponible;
  }
  const propina = validarPropina(i.propina, monto);
  return { monto, propina, total: monto + propina };
}

/**
 * Any form, with the database: todo, partes and monto go through `cotizarPago`. By person or by items the selection is
 * validated and priced (`lineasDeForma`) and S7 "el saldo manda" applies: the amount is min(selection, saldo disponible);
 * when the saldo cuts it, the payment covers the lines that fit and the rest of the money is a plain amount payment.
 * Nothing is written.
 */
export async function cotizarForma(db: DatabaseReader, sesion: Doc<"tableSessions">, estado: EstadoPago, a: FormaPago): Promise<CotizacionForma> {
  if (a.forma !== "persona" && a.forma !== "items") {
    return { ...cotizarPago({ ...a, disponible: estado.disponible, division: estado.division }), lineas: [], recortado: false };
  }
  const todas = await lineasDeForma(db, sesion._id, { forma: a.forma, personaId: a.personaId, seleccion: a.seleccion });
  const seleccion = todas.reduce((x, l) => x + l.monto, 0);
  if (estado.disponible <= 0) throw accessError("CONFLICT", PAGOS_MESA_MSG.sinSaldo);
  const monto = Math.min(seleccion, estado.disponible);
  if (monto <= 0) throw accessError("INVALID_INPUT", PAGOS_MESA_MSG.monto);
  const propina = validarPropina(a.propina, monto);
  return { monto, propina, total: monto + propina, lineas: recortarLineas(todas, monto), recortado: monto < seleccion };
}

/** The equal-parts state of a session (`null` = not split): paid parts and parts in progress (active part holds). */
export async function divisionDeSesion(db: DatabaseReader, sesion: Doc<"tableSessions">): Promise<Division | null> {
  if (sesion.division === undefined) return null;
  const enCurso = (await reservasActivas(db, sesion._id)).filter((h) => h.parte === true).length;
  const { partes, pagadas } = sesion.division;
  return { partes, pagadas, enCurso, faltan: partes - pagadas };
}

/** S12: what the diner and the waiter see: "falta" (saldo) at once, and "pagada" derived. */
export type EstadoPago = {
  /** What is still missing: holds and payments in process already taken off it. */
  saldo: number;
  disponible: number;
  reservado: number;
  enProceso: number;
  /** Derived: saldo 0, nothing in process, and something was paid. The table stays open. */
  pagada: boolean;
  division: Division | null;
  /** pago-por-items S12: the people of the table; equal parts go up to this number. Absent while nobody said how many they are. */
  comensales?: number;
};

export async function estadoDePago(db: DatabaseReader, sesion: Doc<"tableSessions">): Promise<EstadoPago> {
  const cuenta = await cuentaDeSesion(db, sesion._id);
  const { reservado } = await movimientosDeSesion(db, sesion._id);
  return {
    saldo: cuenta.saldo,
    disponible: Math.max(0, cuenta.saldo),
    reservado,
    enProceso: cuenta.enProceso,
    pagada: cuenta.saldo === 0 && cuenta.enProceso === 0 && cuenta.pagado > 0,
    division: await divisionDeSesion(db, sesion),
    ...(sesion.comensales !== undefined ? { comensales: sesion.comensales } : {}),
  };
}

/**
 * S3: fixes or changes the split, only while no part is paid or in progress. Participants 2-30 and
 * never more than the table's comensales (pago-por-items S12); with 1 comensal there is no split,
 * and without the count only the general maximum applies.
 * Divisions stored before that rule are left as they are.
 */
export async function dividirSesion(db: DatabaseWriter, sesion: Doc<"tableSessions">, partes: number): Promise<Division> {
  if (!entero(partes)) throw accessError("INVALID_INPUT", PAGOS_MESA_MSG.partes);
  const comensales = sesion.comensales ?? PARTES_MAX;
  if (comensales < PARTES_MIN) throw accessError("INVALID_INPUT", PAGOS_MESA_MSG.sinDividir);
  if (partes < PARTES_MIN || partes > PARTES_MAX) throw accessError("INVALID_INPUT", PAGOS_MESA_MSG.partes);
  if (partes > comensales) throw accessError("INVALID_INPUT", PAGOS_MESA_MSG.partesComensales(comensales));
  const actual = await divisionDeSesion(db, sesion);
  if (actual !== null && (actual.pagadas > 0 || actual.enCurso > 0)) throw accessError("CONFLICT", PAGOS_MESA_MSG.divisionFija);
  await db.patch(sesion._id, { division: { partes, pagadas: 0 } });
  return { partes, pagadas: 0, enCurso: 0, faltan: partes };
}

export type Reserva =
  | { ok: true; holdId: Id<"balanceHolds">; monto: number; propina: number }
  | { ok: false; motivo: "saldo_cambio"; monto: number; mensaje: string };

/**
 * R3 R4 S13: quotes and reserves in ONE mutation, so two simultaneous payments can never reserve
 * more than the saldo: the second one reads the first's hold (the active-holds index is part of
 * the transaction, so Convex serializes them) and gets what is left, or is rejected with the
 * right message when nothing is. `montoConfirmado` is the amount the diner agreed to; if the
 * recalculated one differs nothing is reserved and the new amount comes back to be confirmed.
 * Does not create the payment: T2/T3 do, linking `balanceHoldId`.
 */
export async function reservarPago(
  ctx: { db: DatabaseWriter },
  a: FormaPago & { sessionId: Id<"tableSessions">; montoConfirmado?: number; venceEn: number },
): Promise<Reserva> {
  const sesion = await ctx.db.get(a.sessionId);
  if (sesion === null || sesion.estado !== "abierta") throw accessError("CONFLICT", MESAS_MSG.sinSesion);
  const estado = await estadoDePago(ctx.db, sesion);
  const q = await cotizarForma(ctx.db, sesion, estado, a);
  if (a.montoConfirmado !== undefined && a.montoConfirmado !== q.monto) {
    return { ok: false, motivo: "saldo_cambio", monto: q.monto, mensaje: PAGOS_MESA_MSG.saldoCambio(q.monto) };
  }
  const holdId = await ctx.db.insert("balanceHolds", {
    sessionId: a.sessionId,
    monto: q.monto,
    estado: "activa",
    ...(a.forma === "partes" ? { parte: true } : {}),
    creadoEn: Date.now(),
    venceEn: a.venceEn,
  });
  await registrarCobertura(ctx, a.sessionId, holdId, q.lineas);
  return { ok: true, holdId, monto: q.monto, propina: q.propina };
}

async function reservaActiva(db: DatabaseWriter, id: Id<"balanceHolds">) {
  const hold = await db.get(id);
  if (hold === null) throw accessError("NOT_FOUND");
  if (hold.estado !== "activa") throw accessError("INVALID_TRANSITION");
  return hold;
}

/** `activa` → `consumida`: its payment was approved. A paid equal part counts in the split. */
export async function consumirReserva(ctx: { db: DatabaseWriter }, id: Id<"balanceHolds">): Promise<void> {
  const hold = await reservaActiva(ctx.db, id);
  await ctx.db.patch(hold._id, { estado: "consumida", resueltaEn: Date.now() });
  await pagarCobertura(ctx, hold._id);
  if (hold.parte === true) {
    const sesion = await ctx.db.get(hold.sessionId);
    if (sesion?.division !== undefined) {
      await ctx.db.patch(sesion._id, { division: { partes: sesion.division.partes, pagadas: sesion.division.pagadas + 1 } });
    }
  }
}

/**
 * `activa` → `liberada`: the payment failed or was cancelled. R5: a hold is NOT freed by time
 * alone; the caller (T2) checks the real payment state first (ADR-004) and only then calls this.
 */
export async function liberarReserva(ctx: { db: DatabaseWriter }, id: Id<"balanceHolds">): Promise<void> {
  const hold = await reservaActiva(ctx.db, id);
  await ctx.db.patch(hold._id, { estado: "liberada", resueltaEn: Date.now() });
  await liberarCobertura(ctx, hold._id);
}

/**
 * T2: the payment of a hold failed for good (rejected, expired, cancelled): frees the hold if it is
 * still active. The caller has already read the real state (ADR-004, R5); a hold that is not
 * active (consumed, already freed) is left as it is.
 */
export async function liberarReservaDePago(
  ctx: { db: DatabaseWriter },
  payment: Pick<Doc<"payments">, "balanceHoldId">,
): Promise<void> {
  if (payment.balanceHoldId === undefined) return;
  const hold = await ctx.db.get(payment.balanceHoldId);
  if (hold?.estado === "activa") await liberarReserva(ctx, hold._id);
}

/** Links the payment created for a hold (the payment also carries `balanceHoldId`). */
export async function vincularPagoAReserva(ctx: { db: DatabaseWriter }, id: Id<"balanceHolds">, paymentId: Id<"payments">) {
  await ctx.db.patch(id, { paymentId });
  await enlazarCobertura(ctx, id, paymentId);
}

/** L4: discounts and closing are rejected while a hold is active or a payment is in progress (any kind). */
export async function asegurarSinPagoEnCurso(db: DatabaseReader, sessionId: Id<"tableSessions">, mensaje: string): Promise<void> {
  if ((await cuentaDeSesion(db, sessionId)).enProceso > 0) throw accessError("CONFLICT", mensaje);
}

