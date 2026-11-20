import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { conciliar as conciliarTodo, type Resumen } from "./_lib/conciliacion";
import { consultarPago, type MpPago } from "./_lib/mpApi";
import { aplicarPago } from "./_lib/pagosProceso";
import { internalIdentityMutation, internalRecordAction, internalWebhookMutation } from "./_lib/wrappers";
import { pagoValidator } from "./pagosProceso";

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
 * S8 (c): re-queries a `processing` payment (its `mpPaymentId` was set from the API) and applies
 * the result as a processed webhook would (R1 R3 R5). Any API or config failure changes nothing.
 */
export const consultar = internalRecordAction({
  table: "payments",
  handler: async (ctx): Promise<void> => {
    const p = ctx.record as Doc<"payments">;
    if (p.estado !== "processing" || p.mpPaymentId === undefined) return;
    const token = process.env.MP_ACCESS_TOKEN ?? "";
    if (token === "") return;
    let pago: MpPago;
    try {
      pago = await consultarPago({ token, paymentId: p.mpPaymentId });
    } catch {
      return; // Unknown real state: nothing changes, the next run asks again.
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
  args: { paymentId: v.id("payments"), pago: pagoValidator },
  handler: async (ctx, { paymentId, pago }): Promise<void> => {
    const p = await ctx.db.get(paymentId);
    if (p === null || p.estado !== "processing" || p.mpPaymentId !== pago.id) return;
    await aplicarPago(ctx, pago);
    const despues = await ctx.db.get(paymentId);
    if (despues !== null && despues.estado === "processing") await ctx.db.patch(paymentId, { actualizadoEn: Date.now() });
  },
});
