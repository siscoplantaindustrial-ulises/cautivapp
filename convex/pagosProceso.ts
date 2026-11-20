import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { consultarOrden, MpApiError, type MpOrden } from "./_lib/mpApi";
import { aplicarPago, TIPOS_ORDEN } from "./_lib/pagosProceso";
import { internalRecordAction, internalWebhookMutation } from "./_lib/wrappers";

/**
 * pagos-mercadopago S4 / L8 / L23: processing of a recorded webhook event. The action asks the
 * Orders API for the order (R1) and hands the result to one mutation that applies it. Any
 * failure leaves the event `fallido` with `intentos` + 1 and the payment untouched; the
 * reconciliation (T7, S8) retries it.
 */

const ERROR_MAX = 300;
const reintentable = (e: Doc<"webhookEvents">) => e.estado === "recibido" || e.estado === "fallido";

/** Processes a `recibido` (or `fallido`) event with a valid signature; anything else is a no-op (R4). */
export const procesar = internalRecordAction({
  table: "webhookEvents",
  handler: async (ctx): Promise<void> => {
    const e = ctx.record as Doc<"webhookEvents">;
    if (e.firmaValida !== true || !reintentable(e)) return;
    // A signed event that is not an order event (e.g. a legacy `payment`) will never be processed: close it.
    if (!TIPOS_ORDEN.includes(e.tipo ?? "") || e.recursoId === undefined) {
      await ctx.runMutation(internal.pagosProceso.fallar, { eventId: e._id, error: "", ignorar: true });
      return;
    }
    const fallar = async (error: string): Promise<void> => {
      await ctx.runMutation(internal.pagosProceso.fallar, { eventId: e._id, error: error.slice(0, ERROR_MAX) });
    };

    const token = process.env.MP_ACCESS_TOKEN ?? "";
    if (token === "") return fallar("MP_ACCESS_TOKEN no está configurado.");
    let pago: MpOrden;
    try {
      pago = await consultarOrden({ token, orderId: e.recursoId });
    } catch (err) {
      // Messages of MpApiError never carry the token; anything else is reported generically.
      return fallar(err instanceof MpApiError ? err.message : "No se pudo consultar a Mercado Pago.");
    }
    await ctx.runMutation(internal.pagosProceso.aplicar, { eventId: e._id, pago });
  },
});

/** A `MpOrden` as the internal mutations receive it. */
export const ordenValidator = v.object({
  id: v.string(),
  status: v.string(),
  statusDetail: v.union(v.string(), v.null()),
  monto: v.number(),
  moneda: v.string(),
  externalReference: v.union(v.string(), v.null()),
  transaccionId: v.union(v.string(), v.null()),
});

/**
 * Applies the API result and closes the event in the same transaction (R3). Internal: only
 * `procesar` calls it, with data it read from the API itself.
 */
export const aplicar = internalWebhookMutation({
  args: { eventId: v.id("webhookEvents"), pago: ordenValidator },
  handler: async (ctx, { eventId, pago }): Promise<void> => {
    const e = await ctx.db.get(eventId);
    if (e === null || !e.firmaValida || !reintentable(e)) return;
    const { error } = await aplicarPago(ctx, pago);
    await ctx.db.patch(eventId, { estado: "procesado", intentos: e.intentos + 1, procesadoEn: Date.now(), error });
  },
});

/**
 * The API (or the config) failed: `fallido`, `intentos` + 1, the payment untouched. With
 * `ignorar` the event is of a topic we never process: `ignorado` instead, so the
 * reconciliation stops picking it up.
 */
export const fallar = internalWebhookMutation({
  args: { eventId: v.id("webhookEvents"), error: v.string(), ignorar: v.optional(v.boolean()) },
  handler: async (ctx, { eventId, error, ignorar }): Promise<void> => {
    const e = await ctx.db.get(eventId);
    if (e === null || !e.firmaValida || !reintentable(e)) return;
    if (ignorar === true) {
      await ctx.db.patch(eventId, { estado: "ignorado" });
      return;
    }
    await ctx.db.patch(eventId, { estado: "fallido", intentos: e.intentos + 1, error });
  },
});
