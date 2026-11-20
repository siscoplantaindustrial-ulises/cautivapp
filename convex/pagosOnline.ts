import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { buscarPagos, crearPreferencia as crearPreferenciaMp, MpApiError, type MpPago } from "./_lib/mpApi";
import { aplicarPago } from "./_lib/pagosProceso";
import { esperaPago, pagoOnlineDisponible, VENCE_MS, vencerIntento } from "./_lib/pagosOrden";
import { internalRecordAction, internalRecordQuery, internalWebhookMutation, publicQuery } from "./_lib/wrappers";
import { pagoValidator } from "./pagosProceso";

/**
 * pagos-mercadopago T4 (S3, S8, S9; L11 b, d): the Mercado Pago side of an online attempt.
 * `crearPreferencia` turns a `created` attempt into a payable `pending` one; `vencer` runs at
 * `venceEn`, asks Mercado Pago for the attempt's payments before releasing anything (ADR-004)
 * and expires it. Any API failure changes nothing: the reconciliation (T7) retries.
 */

const ERROR_MAX = 300;

/** Public: whether customers may choose online payment (credentials configured, S10). */
export const disponible = publicQuery({
  args: {},
  handler: async () => pagoOnlineDisponible(),
});

/** What the preference needs from the order: a title and the customer's page (back_url). */
export const datosPedido = internalRecordQuery({
  table: "orders",
  handler: async (ctx) => {
    const o = ctx.record as Doc<"orders">;
    if (o.takeAway !== undefined) return { titulo: "Pedido take away", ruta: `/take-away/pedido/${o.takeAway.token}` };
    if (o.vianda !== undefined) return { titulo: `Vianda: ${o.vianda.plato}`, ruta: "/viandas" };
    return null;
  },
});

/** S3: creates the Checkout Pro preference of a `created` attempt (amount from the attempt). */
export const crearPreferencia = internalRecordAction({
  table: "payments",
  handler: async (ctx): Promise<void> => {
    const p = ctx.record as Doc<"payments">;
    if (p.estado !== "created" || p.externalReference === undefined) return;
    const fallar = async (error: string): Promise<void> => {
      await ctx.runMutation(internal.pagosOnline.preferenciaFallida, { paymentId: p._id, error: error.slice(0, ERROR_MAX) });
    };
    const token = process.env.MP_ACCESS_TOKEN ?? "";
    const sitio = (process.env.SITE_URL ?? "").replace(/\/+$/, "");
    if (token === "") return fallar("MP_ACCESS_TOKEN no está configurado.");
    if (sitio === "") return fallar("SITE_URL no está configurado.");
    const datos: { titulo: string; ruta: string } | null = await ctx.runQuery(internal.pagosOnline.datosPedido, { recordId: p.orderId });
    if (datos === null) return fallar("El pedido no admite pago online.");
    const venceEn = Date.now() + VENCE_MS;
    try {
      const pref = await crearPreferenciaMp({
        token,
        idempotencyKey: p.idempotencyKey,
        externalReference: p.externalReference,
        titulo: datos.titulo,
        monto: p.monto,
        backUrl: `${sitio}${datos.ruta}`,
        expiraEn: venceEn,
      });
      await ctx.runMutation(internal.pagosOnline.preferenciaCreada, {
        paymentId: p._id,
        mpPreferenceId: pref.id,
        checkoutUrl: pref.checkoutUrl,
        venceEn,
      });
    } catch (err) {
      // MpApiError messages never carry the token; anything else is reported generically.
      return fallar(err instanceof MpApiError ? err.message : "No se pudo crear la preferencia de Mercado Pago.");
    }
  },
});

/** `created` → `pending` with its checkout and expiry; the expiry is scheduled at `venceEn`. */
export const preferenciaCreada = internalWebhookMutation({
  args: { paymentId: v.id("payments"), mpPreferenceId: v.string(), checkoutUrl: v.string(), venceEn: v.number() },
  handler: async (ctx, args): Promise<void> => {
    const p = await ctx.db.get(args.paymentId);
    if (p === null || p.estado !== "created") return;
    const o = await ctx.db.get(p.orderId);
    // L11 (b): an order that no longer waits keeps its attempt `created` (never payable).
    if (o === null || !esperaPago(o)) return;
    await ctx.db.patch(p._id, {
      estado: "pending",
      mpPreferenceId: args.mpPreferenceId,
      checkoutUrl: args.checkoutUrl,
      venceEn: args.venceEn,
      falloPreferencia: undefined,
      actualizadoEn: Date.now(),
    });
    await ctx.scheduler.runAt(args.venceEn, internal.pagosOnline.vencer, { recordId: p._id });
  },
});

/** S8: Mercado Pago (or the config) failed; the attempt stays `created` with the reason. */
export const preferenciaFallida = internalWebhookMutation({
  args: { paymentId: v.id("payments"), error: v.string() },
  handler: async (ctx, { paymentId, error }): Promise<void> => {
    const p = await ctx.db.get(paymentId);
    if (p === null || p.estado !== "created") return;
    await ctx.db.patch(p._id, { falloPreferencia: error, actualizadoEn: Date.now() });
  },
});

/** S9: at `venceEn`, asks Mercado Pago for the attempt's payments, then expires it. */
export const vencer = internalRecordAction({
  table: "payments",
  handler: async (ctx): Promise<void> => {
    const p = ctx.record as Doc<"payments">;
    if (p.estado !== "pending" || p.externalReference === undefined) return;
    const token = process.env.MP_ACCESS_TOKEN ?? "";
    if (token === "") return;
    let pagos: MpPago[];
    try {
      pagos = await buscarPagos({ token, externalReference: p.externalReference });
    } catch {
      return; // Unknown real state: nothing is released (T7 retries).
    }
    await ctx.runMutation(internal.pagosOnline.aplicarVencimiento, { paymentId: p._id, pagos });
  },
});

/** Applies what Mercado Pago reported (as if notified, R1 R3 R5), then expires if still due. */
export const aplicarVencimiento = internalWebhookMutation({
  args: { paymentId: v.id("payments"), pagos: v.array(pagoValidator) },
  handler: async (ctx, { paymentId, pagos }): Promise<void> => {
    for (const pago of pagos) await aplicarPago(ctx, pago);
    await vencerIntento(ctx, paymentId);
  },
});
