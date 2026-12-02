import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { conciliar as conciliarTodo, type Resumen } from "./_lib/conciliacion";
import { consultarOrden, type MpOrden } from "./_lib/mpApi";
import { aplicarPago } from "./_lib/pagosProceso";
import { internalIdentityMutation, internalRecordAction, internalWebhookMutation } from "./_lib/wrappers";
import { ordenValidator } from "./pagosProceso";

/**
 * pagos-mercadopago T7 (S8): reconciliation. One cron entry point schedules the existing record
 * actions in bounded batches (see `_lib/conciliacion.ts`); it never calls Mercado Pago itself.
 * "Mercado Pago no responde: el pago queda pendiente y la conciliación lo reintenta": every
 * path below leaves the state untouched on an API failure, so the next run asks again.
 */

/** Cron entry point (every 5 minutes). Internal, no user: marked identity-level like the other crons. */
export const conciliar = internalIdentityMutation({
  args: {},
  handler: async (ctx): Promise<Resumen> => conciliarTodo(ctx),
});

/**
 * S8 (c, L23 g): re-queries a `processing` payment's order (`mpPaymentId`, set from the API, else
 * `mpOrderId`) and applies the result as a processed webhook would (R1 R3 R5). Any API or config
 * failure changes nothing.
 */
export const consultar = internalRecordAction({
  table: "payments",
  handler: async (ctx): Promise<void> => {
    const p = ctx.record as Doc<"payments">;
    const orderId = p.mpPaymentId ?? p.mpOrderId;
    if (p.estado !== "processing" || orderId === undefined) return;
    // Unknown real state: nothing changes but the throttle, so a payment that keeps failing goes
    // to the back of the batch instead of starving the others (L20); the next run asks again.
    const posponer = async (): Promise<void> => {
      await ctx.runMutation(internal.conciliacion.posponer, { paymentId: p._id });
    };
    const token = process.env.MP_ACCESS_TOKEN ?? "";
    if (token === "") return posponer();
    let pago: MpOrden;
    try {
      pago = await consultarOrden({ token, orderId });
    } catch {
      return posponer();
    }
    await ctx.runMutation(internal.conciliacion.aplicarConsulta, { paymentId: p._id, pago });
  },
});

/**
 * Applies the re-queried payment. If the attempt is still `processing` afterwards its
 * `actualizadoEn` is bumped, so it is asked again only after the idle time (and cannot starve
 * the batch). Internal: only `consultar` calls it, with data it read from the API itself.
 */
export const aplicarConsulta = internalWebhookMutation({
  args: { paymentId: v.id("payments"), pago: ordenValidator },
  handler: async (ctx, { paymentId, pago }): Promise<void> => {
    const p = await ctx.db.get(paymentId);
    if (p === null || p.estado !== "processing" || (p.mpPaymentId ?? p.mpOrderId) !== pago.id) return;
    await aplicarPago(ctx, pago);
    const despues = await ctx.db.get(paymentId);
    if (despues !== null && despues.estado === "processing") await ctx.db.patch(paymentId, { actualizadoEn: Date.now() });
  },
});

/** Throttle only: a `processing` payment the API could not answer for is asked again later. */
export const posponer = internalWebhookMutation({
  args: { paymentId: v.id("payments") },
  handler: async (ctx, { paymentId }): Promise<void> => {
    const p = await ctx.db.get(paymentId);
    if (p !== null && p.estado === "processing") await ctx.db.patch(paymentId, { actualizadoEn: Date.now() });
  },
});
