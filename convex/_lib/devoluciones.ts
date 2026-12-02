import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader, MutationCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import { audit } from "./audit";
import { cancelarPedidoImpago } from "./pagosOrden";
import { ABIERTOS } from "./takeawayPedido";
import type { AuthMutationCtx } from "./wrappers";
import { camino, assertTransicion, estadoTrasDevolucion } from "./pagos";

/**
 * pagos-mercadopago T6 (S7, R7): refund bookkeeping shared by the panel mutation and the
 * Mercado Pago outcome mutations. Amounts are integer cents.
 */

/** R7: refunds that count against `cobrado`: every one not rejected (pending ones reserve). */
export async function devueltoReservado(ctx: { db: DatabaseReader }, paymentId: Id<"payments">): Promise<number> {
  const refunds = await ctx.db.query("refunds").withIndex("by_payment", (q) => q.eq("paymentId", paymentId)).collect();
  return refunds.filter((r) => r.estado !== "rejected").reduce((a, r) => a + r.monto, 0);
}

/**
 * Moves the payment to the state its APPROVED refunds imply (money really returned):
 * `partially_refunded` or `refunded`, through the closed transitions (S12, D1). Re-reads
 * everything, so it is idempotent. Only `estado`/`actualizadoEn` change; never a delete.
 */
export async function sincronizarEstadoDelPago(ctx: MutationCtx, paymentId: Id<"payments">): Promise<Doc<"payments">["estado"] | null> {
  const pago = await ctx.db.get(paymentId);
  if (pago === null) return null;
  const refunds = await ctx.db.query("refunds").withIndex("by_payment", (q) => q.eq("paymentId", paymentId)).collect();
  const devuelto = refunds.filter((r) => r.estado === "approved").reduce((a, r) => a + r.monto, 0);
  if (devuelto <= 0) return pago.estado;
  const destino = estadoTrasDevolucion({ cobrado: pago.monto, devuelto });
  const pasos = camino(pago.estado, destino);
  if (pasos === null) return pago.estado; // e.g. a payment that is not collected: left as is
  let actual = pago.estado;
  for (const paso of pasos) {
    assertTransicion(actual, paso);
    actual = paso;
  }
  if (actual !== pago.estado) await ctx.db.patch(paymentId, { estado: actual, actualizadoEn: Date.now() });
  return actual;
}

export const nuevaClaveDevolucion = (): string => {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return `refund:${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
};

const MOTIVO_MAX = 500;

/**
 * S7 L30: an app refund just left the payment `refunded`. If its order is a take-away or
 * vianda order still open and no other payment of it is collected (`approved` or
 * `partially_refunded`), the order is cancelled with "Devolución total: <motivo>" (items
 * voided, cupo freed, pending attempts cancelled) and audited as `orders.cancel`. Mesa,
 * delivered and already cancelled orders are left alone. Callers invoke it only on the
 * transition into `refunded` made by an app refund, so a replay does nothing more.
 */
export async function cancelarPedidoPorDevolucionTotal(ctx: MutationCtx, paymentId: Id<"payments">, motivoDevolucion: string): Promise<void> {
  const pago = await ctx.db.get(paymentId);
  if (pago === null) return;
  const o = await ctx.db.get(pago.orderId);
  if (o === null || (o.takeAway === undefined && o.vianda === undefined) || !ABIERTOS.includes(o.estado)) return;
  const pagos = await ctx.db.query("payments").withIndex("by_order", (q) => q.eq("orderId", o._id)).collect();
  if (pagos.some((p) => p._id !== pago._id && (p.estado === "approved" || p.estado === "partially_refunded"))) return;
  const motivo = `Devolución total: ${motivoDevolucion}`.slice(0, MOTIVO_MAX);
  await cancelarPedidoImpago(ctx, o, motivo);
  await audit(ctx, {
    accion: "orders.cancel",
    entidad: "orders",
    id: o._id,
    antes: { estado: o.estado },
    despues: { estado: "cancelado" },
    motivo,
  });
}

/**
 * blindaje-qa S9 (P1): rejecting a take away order refunds what was paid online. Every
 * collected Mercado Pago payment of the order gets a `pending` refund for what is still
 * unreturned (pending refunds reserve their amount, so a replay refunds nothing twice), sent
 * by the same `devoluciones:enviar` action as a refund from Pagos, and audited as
 * `payments.refund`. Unpaid and manual payments are left alone.
 */
export async function devolverPagosPorRechazo(ctx: AuthMutationCtx, orderId: Id<"orders">, motivoRechazo: string): Promise<void> {
  const pagos = await ctx.db.query("payments").withIndex("by_order", (q) => q.eq("orderId", orderId)).collect();
  const motivo = `Rechazo del pedido: ${motivoRechazo}`.slice(0, MOTIVO_MAX);
  for (const pago of pagos) {
    if (pago.medio !== "mercadopago" || (pago.estado !== "approved" && pago.estado !== "partially_refunded")) continue;
    const devuelto = await devueltoReservado(ctx, pago._id);
    const restante = pago.monto - devuelto;
    if (restante <= 0) continue;
    const now = Date.now();
    const refundId = await ctx.db.insert("refunds", {
      paymentId: pago._id,
      monto: restante,
      motivo,
      estado: "pending",
      idempotencyKey: nuevaClaveDevolucion(),
      registradoPor: ctx.user._id,
      intentos: 0,
      creadoEn: now,
      actualizadoEn: now,
    });
    await audit(ctx, {
      accion: "payments.refund",
      entidad: "payments",
      id: pago._id,
      antes: { estado: pago.estado, devuelto },
      despues: { refundId, monto: restante, estadoDevolucion: "pending", estado: pago.estado, medio: pago.medio },
      motivo,
    });
    await ctx.scheduler.runAfter(0, internal.devoluciones.enviar, { recordId: refundId });
  }
}

/**
 * blindaje-qa S9: the refund of a rejected (cancelled) take away order could not be completed
 * (Mercado Pago refused it or is unreachable). The payment stays `approved`, so it is flagged
 * for review in Pagos (audited, no user: the system did it) instead of staying silently
 * approved. Refunds of anything else are left to the existing flow. Idempotent by motivo.
 */
export async function marcarDevolucionPendiente(ctx: MutationCtx, paymentId: Id<"payments">, error: string): Promise<void> {
  const pago = await ctx.db.get(paymentId);
  if (pago === null) return;
  const order = await ctx.db.get(pago.orderId);
  if (order === null || order.takeAway === undefined || order.estado !== "cancelado") return;
  const motivo = `No se pudo devolver el pago del pedido rechazado: ${error}`.slice(0, MOTIVO_MAX);
  if (pago.revision?.motivo === motivo) return;
  const en = Date.now();
  await ctx.db.patch(pago._id, { revision: { motivo, en }, actualizadoEn: en });
  await audit(ctx, {
    accion: "payments.revision",
    entidad: "payments",
    id: pago._id,
    antes: { estado: pago.estado, revision: pago.revision ?? null },
    despues: { estado: pago.estado, revision: { motivo, en } },
    motivo,
  });
}
