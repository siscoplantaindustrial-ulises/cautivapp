import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { accessError } from "./_lib/errors";
import { emitirReciboDevolucion, emitirReciboPago, vistasRecibos } from "./_lib/recibos";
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
    await emitirReciboPago(ctx, (ctx.record as Doc<"payments">)._id);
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
