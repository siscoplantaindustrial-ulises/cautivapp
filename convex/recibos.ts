import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { accessError } from "./_lib/errors";
import { emitirReciboCuenta, emitirReciboDevolucion, emitirReciboPago, vistasRecibos } from "./_lib/recibos";
import { ESTADOS_CON_RECIBO } from "./_lib/recibos";
import { sesionDelAcceso } from "./_lib/mesas";
import { authQuery, customerQuery, internalRecordMutation, publicQuery } from "./_lib/wrappers";

/**
 * recibo-pdf T1: immutable receipts (see `_lib/recibos.ts`). Readers only get receipts of the
 * order the caller can prove access to: its tracking token (S8), the customer who owns a vianda
 * order, or staff with `payments.register` (S11). Anything else is "not found".
 */

/** S12: issues the receipt of a settled payment. Idempotent; scheduled by whoever settles it and re-scheduled by the reconciliation. */
export const emitirPago = internalRecordMutation({
  table: "payments",
  handler: async (ctx): Promise<void> => {
    const pago = ctx.record as Doc<"payments">;
    await emitirReciboPago(ctx, pago._id);
    // recibo-mesa S5: a settled table payment may have taken the saldo to zero; also re-run by the retry of a payment without receipt.
    if (pago.sessionId !== undefined && ESTADOS_CON_RECIBO.includes(pago.estado)) await emitirReciboCuenta(ctx, pago.sessionId, pago.orderId);
  },
});

/** S10: issues the receipt of an approved refund. Idempotent. */
export const emitirDevolucion = internalRecordMutation({
  table: "refunds",
  handler: async (ctx): Promise<void> => {
    await emitirReciboDevolucion(ctx, (ctx.record as Doc<"refunds">)._id);
  },
});

/**
 * S8: the receipts (payments and refunds, oldest first) of the take-away or vianda order of a
 * tracking token. Unknown or altered token → null, never another order's receipt.
 */
export const porToken = publicQuery({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    if (token.length === 0 || token.length > 64) return null;
    const ta = await ctx.db.query("orders").withIndex("by_takeaway_token", (q) => q.eq("takeAway.token", token)).unique();
    const order = ta ?? (await ctx.db.query("orders").withIndex("by_vianda_token", (q) => q.eq("vianda.token", token)).unique());
    if (order === null) return null;
    const filas = await ctx.db.query("recibos").withIndex("by_order", (q) => q.eq("orderId", order._id)).collect();
    return vistasRecibos(ctx, filas);
  },
});

/**
 * recibo-mesa S3 S4: the receipts of a table payment, only for the device that paid: the payment must be of the
 * session of the token and carry the same access (`payments.accesoId`: set when the diner paid with Mercado Pago or
 * asked the waiter to charge, so the waiter's confirmation reaches the same device). Another device of the table,
 * another table, a payment nobody asked for (a waiter charge with no prior request) or an altered id → null.
 */
export const deMiPagoMesa = publicQuery({
  args: { qrId: v.string(), token: v.string(), pagoId: v.string() },
  handler: async (ctx, args) => {
    const r = await sesionDelAcceso(ctx.db, args.qrId, args.token);
    const pagoId = ctx.db.normalizeId("payments", args.pagoId);
    if (r === null || pagoId === null) return null;
    const p = await ctx.db.get(pagoId);
    if (p === null || p.sessionId !== r.sesion._id || p.accesoId !== r.acceso._id) return null;
    return vistasRecibos(ctx, await ctx.db.query("recibos").withIndex("by_payment", (q) => q.eq("paymentId", p._id)).collect());
  },
});

/**
 * recibo-mesa S5 (L3): the full-bill receipt of the session, for ANY device with valid access to it (the bill is visible to all
 * the table; it shows no payer, only the payment medios). Another table, no access or a bad token → null; also null until issued.
 */
export const deCuentaMesa = publicQuery({
  args: { qrId: v.string(), token: v.string() },
  handler: async (ctx, args) => {
    const r = await sesionDelAcceso(ctx.db, args.qrId, args.token);
    if (r === null) return null;
    const fila = await ctx.db.query("recibos").withIndex("by_session", (q) => q.eq("sessionId", r.sesion._id)).first();
    return fila === null ? null : (await vistasRecibos(ctx, [fila]))[0];
  },
});

/** recibo-mesa S5: staff reprint of the full-bill receipt, by session. */
export const delaCuenta = authQuery({
  args: { sessionId: v.id("tableSessions") },
  permission: "payments.register",
  handler: async (ctx, { sessionId }) => {
    if ((await ctx.db.get(sessionId)) === null) throw accessError("NOT_FOUND");
    return vistasRecibos(ctx, await ctx.db.query("recibos").withIndex("by_session", (q) => q.eq("sessionId", sessionId)).collect());
  },
});

/** recibo-mesa S6: the receipts of the payments made from this device in the current session, oldest first. Null without access. */
export const misDeMesa = publicQuery({
  args: { qrId: v.string(), token: v.string() },
  handler: async (ctx, args) => {
    const r = await sesionDelAcceso(ctx.db, args.qrId, args.token);
    if (r === null) return null;
    const pagos = await ctx.db.query("payments").withIndex("by_session", (q) => q.eq("sessionId", r.sesion._id)).collect();
    const filas: Doc<"recibos">[] = [];
    for (const p of pagos) {
      if (p.accesoId !== r.acceso._id) continue;
      filas.push(...(await ctx.db.query("recibos").withIndex("by_payment", (q) => q.eq("paymentId", p._id)).collect()));
    }
    return vistasRecibos(ctx, filas);
  },
});

const MIS_RECIBOS = 50;

/** S8: "mis recibos": the receipts of the vianda orders of the signed-in customer, oldest first (last 50). */
export const misRecibos = customerQuery({
  args: {},
  handler: async (ctx) => {
    const filas = await ctx.db
      .query("recibos")
      .withIndex("by_customer", (q) => q.eq("customerId", ctx.customer._id))
      .order("desc")
      .take(MIS_RECIBOS);
    return vistasRecibos(ctx, filas);
  },
});

/** S11: staff reprint, by order. */
export const delPedido = authQuery({
  args: { orderId: v.id("orders") },
  permission: "payments.register",
  handler: async (ctx, { orderId }) => {
    if ((await ctx.db.get(orderId)) === null) throw accessError("NOT_FOUND");
    return vistasRecibos(ctx, await ctx.db.query("recibos").withIndex("by_order", (q) => q.eq("orderId", orderId)).collect());
  },
});

/** S11: staff reprint, by payment (its receipt and the receipts of its refunds). */
export const delPago = authQuery({
  args: { paymentId: v.id("payments") },
  permission: "payments.register",
  handler: async (ctx, { paymentId }) => {
    if ((await ctx.db.get(paymentId)) === null) throw accessError("NOT_FOUND");
    return vistasRecibos(ctx, await ctx.db.query("recibos").withIndex("by_payment", (q) => q.eq("paymentId", paymentId)).collect());
  },
});
