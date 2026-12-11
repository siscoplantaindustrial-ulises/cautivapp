import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader, MutationCtx } from "../_generated/server";
import { audit } from "./audit";
import { accessError } from "./errors";
import { llamarPorPago, resolverLlamadoDePago } from "./llamados";
import { MESAS_MSG } from "./mesas";
import { assertMonto, assertTransicion } from "./pagos";
import { consumirReserva, type FormaPago, liberarReservaDePago, montoTexto, reservarPago, vincularPagoAReserva } from "./pagosMesa";
import { CLAVE, PAGOS_MESA_ONLINE_MSG, pagoMpAbiertoDe, pedidoAncla } from "./pagosMesaPago";
import { pagosDeSesion } from "./pagosSesion";
import { programarReciboPago } from "./recibos";

/**
 * pago-en-mesa T7 (ADR-010, S15 S16 S17): a diner chooses efectivo or tarjeta. The table reserves the
 * amount (hold), a `pending` session payment is linked to it, and the waiter is called like with
 * llamar-mozo ("Quiere pagar con efectivo: $ X", answerable with "Voy"). The waiter's "Cobrado"
 * approves it; the diner who asked or a waiter cancels it. NOTHING frees the hold by time (S17: "no
 * se libera solo, así no se cobra doble"): the row has no `venceEn` and is not Mercado Pago, so the
 * reconciliation and the expiry paths (which read `venceEn` / `mpOrderId` / `externalReference`) never pick it up.
 */

export const MEDIOS_PEDIDO = ["efectivo", "tarjeta"] as const;
export type MedioPedido = (typeof MEDIOS_PEDIDO)[number];
const ROTULO: Record<MedioPedido, string> = { efectivo: "efectivo", tarjeta: "tarjeta" };

export const PEDIDO_MSG = {
  yaTiene: "Ya tenés un pedido de pago esperando al mozo. Cancelalo para pedir otro.",
  cancelado: "El pedido de pago ya fue cancelado.",
  cobrado: "El pedido de pago ya fue cobrado: no se puede cancelar.",
  noDisponible: "Ese pedido de pago ya no está disponible.",
  ajeno: "Solo quien pidió el pago puede cancelarlo: avisale al mozo.",
} as const;

export type InicioPedido =
  | { ok: true; pagoId: Id<"payments">; monto: number; propina: number; total: number }
  | { ok: false; motivo: "saldo_cambio"; monto: number; mensaje: string };

const resultado = (p: Doc<"payments">): InicioPedido => ({
  ok: true,
  pagoId: p._id,
  monto: p.monto,
  propina: p.propina ?? 0,
  total: p.monto + (p.propina ?? 0),
});

/** A diner request: a session payment, not Mercado Pago, that remembers the access that asked. */
const esPedido = (p: Doc<"payments">) => p.sessionId !== undefined && p.accesoId !== undefined && (p.medio === "efectivo" || p.medio === "tarjeta");

/**
 * S15 S16: the diner asks to pay `forma` of the table with `medio`. In ONE mutation: quote (R1), hold
 * (R4), the `pending` payment linked to the hold, and the call to the waiter. Idempotent per client key
 * and session (a retry returns the same payment, takes no saldo twice and does not call again). One open
 * request per diner access (a stuck one would hold saldo for good, since nothing frees it by time); other
 * diners of the table may each have theirs. S13: a changed saldo reserves nothing and returns the new amount.
 */
export async function pedirPagoMesa(
  ctx: MutationCtx,
  r: { sesion: Doc<"tableSessions">; mesa: Doc<"tables">; acceso: Doc<"tableAccesses"> },
  a: FormaPago & { clave: string; medio: MedioPedido; montoConfirmado?: number },
): Promise<InicioPedido> {
  if (!CLAVE.test(a.clave)) throw accessError("INVALID_INPUT", PAGOS_MESA_ONLINE_MSG.clave);
  const idempotencyKey = `pedido-mesa:${r.sesion._id}:${a.clave}`;
  const previo = await ctx.db.query("payments").withIndex("by_idempotency_key", (q) => q.eq("idempotencyKey", idempotencyKey)).first();
  if (previo !== null) return resultado(previo);
  const abiertos = (await pagosDeSesion(ctx.db, r.sesion._id)).filter(
    (p) => esPedido(p) && p.estado === "pending" && p.accesoId === r.acceso._id,
  );
  if (abiertos.length > 0) throw accessError("CONFLICT", PEDIDO_MSG.yaTiene);
  // T10 (S19): one open payment of any kind per diner access: an open Mercado Pago payment of its own blocks a request.
  if ((await pagoMpAbiertoDe(ctx.db, r.sesion._id, r.acceso._id)) !== null) throw accessError("CONFLICT", PAGOS_MESA_ONLINE_MSG.tieneMp);

  const now = Date.now();
  // The hold never frees by time: `venceEn` is only the field the table requires, far away on purpose.
  const q = await reservarPago(ctx, {
    sessionId: r.sesion._id,
    forma: a.forma,
    monto: a.monto,
    personaId: a.personaId,
    seleccion: a.seleccion,
    propina: a.propina,
    montoConfirmado: a.montoConfirmado,
    venceEn: Number.MAX_SAFE_INTEGER,
  });
  if (!q.ok) return q;
  assertMonto(q.monto);
  const id = await ctx.db.insert("payments", {
    orderId: await pedidoAncla(ctx, r.sesion._id),
    sessionId: r.sesion._id,
    balanceHoldId: q.holdId,
    accesoId: r.acceso._id,
    forma: a.forma,
    monto: q.monto,
    ...(q.propina > 0 ? { propina: q.propina } : {}),
    moneda: "ARS",
    medio: a.medio,
    estado: "pending",
    idempotencyKey,
    creadoEn: now,
    actualizadoEn: now,
  });
  await vincularPagoAReserva(ctx, q.holdId, id);
  await llamarPorPago(ctx, {
    sessionId: r.sesion._id,
    tableId: r.mesa._id,
    mesaNumero: r.mesa.numero,
    pagoId: id,
    medioTexto: ROTULO[a.medio],
    totalTexto: montoTexto(q.monto + q.propina),
  });
  return { ok: true, pagoId: id, monto: q.monto, propina: q.propina, total: q.monto + q.propina };
}

async function pedidoDe(ctx: Pick<MutationCtx, "db">, pagoId: Id<"payments">): Promise<Doc<"payments">> {
  const p = await ctx.db.get(pagoId);
  if (p === null) throw accessError("NOT_FOUND");
  if (!esPedido(p)) throw accessError("CONFLICT", PEDIDO_MSG.noDisponible);
  return p;
}

export type Cobrado = { pagoId: Id<"payments">; monto: number; propina: number; total: number; yaCobrado: boolean };

/**
 * S15: the waiter's "Cobrado". `pending → approved` (through the closed transitions of the payment
 * states, which stay as they are), `registradoPor` = the waiter, the hold is consumed (an equal part
 * advances the split), the call is closed and `payments.register` is audited. Idempotent: a second tap
 * returns the first result with `yaCobrado` and touches nothing. A cancelled request is rejected.
 * The caller checks `payments.register`.
 */
export async function confirmarPedido(
  ctx: MutationCtx & { user: { _id: Id<"users"> } },
  pagoId: Id<"payments">,
): Promise<Cobrado> {
  const p = await pedidoDe(ctx, pagoId);
  const salida = (yaCobrado: boolean): Cobrado => ({ pagoId: p._id, monto: p.monto, propina: p.propina ?? 0, total: p.monto + (p.propina ?? 0), yaCobrado });
  if (p.estado === "approved") return salida(true);
  if (p.estado === "cancelled") throw accessError("CONFLICT", PEDIDO_MSG.cancelado);
  if (p.estado !== "pending") throw accessError("CONFLICT", PEDIDO_MSG.noDisponible);
  const sesion = await ctx.db.get(p.sessionId!);
  if (sesion === null || sesion.estado !== "abierta") throw accessError("CONFLICT", MESAS_MSG.sinSesion);
  const hold = p.balanceHoldId === undefined ? null : await ctx.db.get(p.balanceHoldId);
  if (hold?.estado !== "activa") throw accessError("CONFLICT", PEDIDO_MSG.noDisponible);
  // The closed set has no direct `pending → approved` (and Mercado Pago relies on that): the payment goes through
  // `processing` in this one mutation and both steps must be valid.
  assertTransicion("pending", "processing");
  assertTransicion("processing", "approved");

  await ctx.db.patch(p._id, { estado: "approved", registradoPor: ctx.user._id, actualizadoEn: Date.now() });
  await consumirReserva(ctx, hold._id);
  // recibo-mesa S4: the receipt is issued apart (scheduled), so it can never undo the charge.
  await programarReciboPago(ctx, p._id);
  await resolverLlamadoDePago(ctx, p._id, { estado: "atendido", userId: ctx.user._id });
  await audit(ctx, {
    accion: "payments.register",
    entidad: "payments",
    id: p._id,
    antes: { estado: "pending" },
    despues: {
      orderId: p.orderId,
      sessionId: p.sessionId,
      medio: p.medio,
      monto: p.monto,
      ...(p.propina !== undefined ? { propina: p.propina } : {}),
      estado: "approved",
    },
  });
  return salida(false);
}

export type Cancelado = { pagoId: Id<"payments">; yaCancelado: boolean };

/**
 * S17: cancels a pending request: `pending → cancelled`, the hold is released, the call is closed.
 * Idempotent (`yaCancelado`); a confirmed request is rejected. `acceso` is set when the diner cancels
 * (only the access that asked may); a waiter passes nothing (the caller checks `payments.register`).
 */
export async function cancelarPedido(
  ctx: MutationCtx,
  pagoId: Id<"payments">,
  quien: { sesionId: Id<"tableSessions">; accesoId: Id<"tableAccesses"> } | null,
): Promise<Cancelado> {
  const p = await pedidoDe(ctx, pagoId);
  if (quien !== null) {
    if (p.sessionId !== quien.sesionId) throw accessError("NOT_FOUND");
    if (p.accesoId !== quien.accesoId) throw accessError("FORBIDDEN", PEDIDO_MSG.ajeno);
  }
  if (p.estado === "cancelled") return { pagoId: p._id, yaCancelado: true };
  if (p.estado === "approved") throw accessError("CONFLICT", PEDIDO_MSG.cobrado);
  if (p.estado !== "pending") throw accessError("CONFLICT", PEDIDO_MSG.noDisponible);
  await ctx.db.patch(p._id, { estado: "cancelled", actualizadoEn: Date.now() });
  await liberarReservaDePago(ctx, p);
  await resolverLlamadoDePago(ctx, p._id, { estado: "cancelado" });
  return { pagoId: p._id, yaCancelado: false };
}

export type PedidoPendiente = {
  _id: Id<"payments">;
  medio: MedioPedido;
  monto: number;
  propina: number;
  total: number;
  creadoEn: number;
};

/**
 * The pending requests of a session, oldest first, for the screens ("esperando al mozo" + Cancelar for
 * the diner, Cobrado / Cancelar for the waiter). With `accesoId` only that diner's own.
 */
export async function pedidosPendientes(
  db: DatabaseReader,
  sessionId: Id<"tableSessions">,
  accesoId?: Id<"tableAccesses">,
): Promise<(PedidoPendiente & { propio?: true })[]> {
  const pagos = await pagosDeSesion(db, sessionId);
  return pagos
    .filter((p) => esPedido(p) && p.estado === "pending" && (accesoId === undefined || p.accesoId === accesoId))
    .sort((a, b) => a.creadoEn - b.creadoEn)
    .map((p) => ({
      _id: p._id,
      medio: p.medio as MedioPedido,
      monto: p.monto,
      propina: p.propina ?? 0,
      total: p.monto + (p.propina ?? 0),
      creadoEn: p.creadoEn,
      ...(accesoId !== undefined ? { propio: true as const } : {}),
    }));
}
