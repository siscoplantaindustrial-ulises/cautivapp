import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { audit } from "./audit";
import { encolarAviso } from "./avisos";
import { duenos } from "./descuentos";
import { accessError } from "./errors";
import { MESAS_MSG } from "./mesas";
import { v } from "convex/values";
import { assertMonto, assertTransicion, type MedioPago } from "./pagos";
import { estadoDePago, type FormaPago, reservarPago, consumirReserva, vincularPagoAReserva } from "./pagosMesa";
import { liberarCobertura } from "./pagosMesaItems";
import { CLAVE, PAGOS_MESA_ONLINE_MSG, pedidoAncla } from "./pagosMesaPago";
import { nuevaClave } from "./pagosOrden";
import { programarReciboPago } from "./recibos";

/**
 * pago-en-mesa T3 (ADR-010, S10 S11): manual table payments (efectivo / transferencia) at SESSION
 * level, and their annulment. A manual payment goes through the same primitives as Mercado Pago:
 * it takes a balance hold (R4, so it can never exceed the saldo disponible, R9), becomes an
 * `approved` `payments` row with `sessionId` and an anchor order, and consumes the hold in the same
 * mutation (an equal part advances the split). The caller checks the permission.
 */

/**
 * pago-en-mesa S15 (L13): the means the waiter can register for a TABLE. Take-away, viandas and `comandas:cobrar`
 * keep `medioManualValidator` (efectivo / transferencia): `tarjeta` is only for table payments.
 */
export const medioMesaValidator = v.union(v.literal("efectivo"), v.literal("transferencia"), v.literal("tarjeta"));

export const MENSAJES_COBRO_MESA = {
  sinSaldo: "La mesa no tiene saldo para cobrar.",
  enProceso: "La mesa tiene un pago en proceso: esperá a que se resuelva antes de cobrar.",
} as const;

export const ANULACION_MSG = {
  motivo: "Indicá el motivo de la anulación.",
  motivoMax: "El motivo no puede superar los 500 caracteres.",
  mercadoPago: "Un pago de Mercado Pago no se anula: se devuelve.",
  noManual: "Solo se pueden anular cobros manuales de una mesa.",
  estado: "Ese cobro ya no se puede anular.",
} as const;

/** Same bound as the audit motivo (`MOTIVO_MAX` in audit.ts), so a valid motivo is always auditable. */
export const MOTIVO_ANULACION_MAX = 500;

export type CobroManual = { pagoId: Id<"payments">; monto: number; propina: number; total: number };

const resultado = (p: Doc<"payments">): CobroManual => ({
  pagoId: p._id,
  monto: p.monto,
  propina: p.propina ?? 0,
  total: p.monto + (p.propina ?? 0),
});

/**
 * S10 R8 R9: the waiter collects `forma` (todo | partes | monto) of the table by hand. The amount is
 * computed here from the saldo disponible; the tip (S8) is kept apart. Idempotent per `clave` and
 * session: a retry returns the first payment and changes nothing. Without `clave` (old callers) a
 * retry is stopped by the saldo itself. "Todo" is refused while something is in process (a hold or
 * an online payment could still settle); a partial amount only ever takes what is disponible.
 * The "caja abierta" requirement of R8 is not built while caja-diaria is paused.
 */
export async function cobrarManualMesa(
  ctx: MutationCtx & { user: { _id: Id<"users"> } },
  sessionId: Id<"tableSessions">,
  a: FormaPago & { medio: MedioPago; clave?: string },
): Promise<CobroManual> {
  if (a.clave !== undefined && !CLAVE.test(a.clave)) throw accessError("INVALID_INPUT", PAGOS_MESA_ONLINE_MSG.clave);
  const idempotencyKey = a.clave === undefined ? `manual:${nuevaClave()}` : `manual-mesa:${sessionId}:${a.clave}`;
  if (a.clave !== undefined) {
    const previo = await ctx.db.query("payments").withIndex("by_idempotency_key", (q) => q.eq("idempotencyKey", idempotencyKey)).first();
    if (previo !== null) return resultado(previo);
  }
  const sesion = await ctx.db.get(sessionId);
  if (sesion === null || sesion.estado !== "abierta") throw accessError("CONFLICT", MESAS_MSG.sinSesion);

  const estado = await estadoDePago(ctx.db, sesion);
  if (a.forma === "todo" && estado.enProceso > 0) throw accessError("CONFLICT", MENSAJES_COBRO_MESA.enProceso);
  if (estado.disponible <= 0) throw accessError("CONFLICT", MENSAJES_COBRO_MESA.sinSaldo);

  const now = Date.now();
  const r = await reservarPago(ctx, { sessionId, forma: a.forma, monto: a.monto, personaId: a.personaId, seleccion: a.seleccion, propina: a.propina, venceEn: now });
  // Without `montoConfirmado` the reservation never asks for a new confirmation.
  if (!r.ok) throw accessError("INTERNAL");
  assertMonto(r.monto);
  const orderId = await pedidoAncla(ctx, sessionId);
  const id = await ctx.db.insert("payments", {
    orderId,
    sessionId,
    balanceHoldId: r.holdId,
    forma: a.forma,
    monto: r.monto,
    ...(r.propina > 0 ? { propina: r.propina } : {}),
    moneda: "ARS",
    medio: a.medio,
    estado: "approved",
    idempotencyKey,
    registradoPor: ctx.user._id,
    creadoEn: now,
    actualizadoEn: now,
  });
  await vincularPagoAReserva(ctx, r.holdId, id);
  await consumirReserva(ctx, r.holdId);
  // recibo-mesa S1: the receipt is issued apart (scheduled), so it can never undo the charge.
  await programarReciboPago(ctx, id);
  await audit(ctx, {
    accion: "payments.register",
    entidad: "payments",
    id,
    antes: null,
    despues: { orderId, sessionId, medio: a.medio, monto: r.monto, ...(r.propina > 0 ? { propina: r.propina } : {}), estado: "approved" },
  });
  return { pagoId: id, monto: r.monto, propina: r.propina, total: r.monto + r.propina };
}

export type Anulacion = { pagoId: Id<"payments">; yaAnulado: boolean };

/** S11: the motivo is trimmed, not empty and as long as an audit motivo allows. */
export function motivoDeAnulacion(motivo: string): string {
  const m = motivo.trim();
  if (m === "") throw accessError("INVALID_INPUT", ANULACION_MSG.motivo);
  if (m.length > MOTIVO_ANULACION_MAX) throw accessError("INVALID_INPUT", ANULACION_MSG.motivoMax);
  return m;
}

/**
 * S11 (L2): an encargado or dueño annuls a manual (efectivo / transferencia) payment of an open
 * table session, with a motivo. The row is never deleted: it goes `approved → annulled`, so it
 * leaves `pagado` (and the saldo grows back) while the audit keeps who, when and why. A paid equal
 * part is given back to the split. Mercado Pago payments are refused (they are refunded in
 * devoluciones); so is anything not `approved` (a refunded payment is already corrected).
 * Idempotent: a second call returns `yaAnulado` and touches nothing. The caller checks `payments.void`.
 */
export async function anularCobroManual(
  ctx: MutationCtx & { user: { _id: Id<"users"> } },
  pagoId: Id<"payments">,
  motivoCrudo: string,
): Promise<Anulacion> {
  const pago = await ctx.db.get(pagoId);
  if (pago === null) throw accessError("NOT_FOUND");
  const motivo = motivoDeAnulacion(motivoCrudo);
  if (pago.medio === "mercadopago") throw accessError("CONFLICT", ANULACION_MSG.mercadoPago);
  if (pago.sessionId === undefined) throw accessError("CONFLICT", ANULACION_MSG.noManual);
  if (pago.estado === "annulled") return { pagoId, yaAnulado: true };
  if (pago.estado !== "approved") throw accessError("CONFLICT", ANULACION_MSG.estado);
  assertTransicion(pago.estado, "annulled");
  const sesion = await ctx.db.get(pago.sessionId);
  if (sesion === null || sesion.estado !== "abierta") throw accessError("CONFLICT", MESAS_MSG.sinSesion);

  const now = Date.now();
  await ctx.db.patch(pago._id, { estado: "annulled", anuladoPor: ctx.user._id, anuladoEn: now, motivoAnulacion: motivo, actualizadoEn: now });
  // A paid equal part goes back to the split ("faltan N de M" grows again).
  const hold = pago.balanceHoldId === undefined ? null : await ctx.db.get(pago.balanceHoldId);
  // pago-por-items: what the payment covered of each item is free again (the items can be paid again).
  if (hold !== null) await liberarCobertura(ctx, hold._id, ["pagada"]);
  if (hold?.parte === true && sesion.division !== undefined && sesion.division.pagadas > 0) {
    await ctx.db.patch(sesion._id, { division: { partes: sesion.division.partes, pagadas: sesion.division.pagadas - 1 } });
  }
  await audit(ctx, {
    accion: "payments.void",
    entidad: "payments",
    id: pago._id,
    antes: { estado: pago.estado, medio: pago.medio, monto: pago.monto, ...(pago.propina !== undefined ? { propina: pago.propina } : {}) },
    despues: { estado: "annulled" },
    motivo,
  });
  // Avisos R5 (as for discounts): place only, never the amount, the motivo or the people.
  const mesa = await ctx.db.get(sesion.tableId);
  await encolarAviso(
    ctx,
    {
      clave: `pago.anulado:${pago._id}`,
      titulo: "Cobro anulado",
      cuerpo: `Mesa ${mesa?.numero ?? ""} · Se anuló un cobro manual`,
      url: "/panel/auditoria",
    },
    await duenos(ctx),
  );
  return { pagoId, yaAnulado: false };
}
