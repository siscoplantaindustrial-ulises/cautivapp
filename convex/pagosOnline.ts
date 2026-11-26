import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { cancelarOrden as cancelarOrdenMp, consultarOrden, crearOrden as crearOrdenMp, MpApiError, type MpOrden } from "./_lib/mpApi";
import { aplicarPago } from "./_lib/pagosProceso";
import { PAGOS_MESA_ONLINE_MSG } from "./_lib/pagosMesaPago";
import { esperaPago, pagoOnlineDisponible, VENCE_MESA_MS, VENCE_MS, vencerIntento } from "./_lib/pagosOrden";
import { internalRecordAction, internalRecordQuery, internalWebhookMutation, publicQuery } from "./_lib/wrappers";
import { ordenValidator } from "./pagosProceso";

/**
 * pagos-mercadopago T4 / T9 (S3, S8, S9; L11 b, d; L23): the Mercado Pago side of an online attempt
 * (one attempt = one Orders API order). `crearOrden` turns a `created` attempt into a payable
 * `pending` one; `vencer` runs at `venceEn`, reads the attempt's order from Mercado Pago before
 * releasing anything (ADR-004) and expires it. Any API failure changes nothing: the reconciliation (T7) retries.
 */

const ERROR_MAX = 300;

/** Public: whether customers may choose online payment (credentials configured, S10). */
export const disponible = publicQuery({
  args: {},
  handler: async () => pagoOnlineDisponible(),
});

/** What the Mercado Pago order needs from our order: a title and the customer's page (return URLs). */
export const datosPedido = internalRecordQuery({
  table: "orders",
  handler: async (ctx) => {
    const o = ctx.record as Doc<"orders">;
    if (o.takeAway !== undefined) return { titulo: "Pedido take away", ruta: `/take-away/pedido/${o.takeAway.token}` };
    if (o.vianda !== undefined) return { titulo: `Vianda: ${o.vianda.plato}`, ruta: "/viandas" };
    // pago-en-mesa: a table payment is anchored to a mesa order; the diner returns to "Mi mesa".
    if (o.sessionId !== undefined) {
      const sesion = await ctx.db.get(o.sessionId);
      const mesa = sesion === null ? null : await ctx.db.get(sesion.tableId);
      return { titulo: mesa === null ? "Pago de la mesa" : `Mesa ${mesa.numero}`, ruta: "/mesa" };
    }
    return null;
  },
});

/** pago-en-mesa: whether a table payment still has its balance hold active (a freed one must not get an MP order). */
export const reservaVigente = internalRecordQuery({
  table: "payments",
  handler: async (ctx) => {
    const p = ctx.record as Doc<"payments">;
    const hold = p.balanceHoldId === undefined ? null : await ctx.db.get(p.balanceHoldId);
    return hold?.estado === "activa";
  },
});

/** S3: creates the Checkout Pro order (Orders API) of a `created` attempt (amount from the attempt). */
export const crearOrden = internalRecordAction({
  table: "payments",
  handler: async (ctx): Promise<void> => {
    const p = ctx.record as Doc<"payments">;
    if (p.estado !== "created" || p.externalReference === undefined) return;
    const fallar = async (error: string): Promise<void> => {
      await ctx.runMutation(internal.pagosOnline.preferenciaFallida, { paymentId: p._id, error: error.slice(0, ERROR_MAX) });
    };
    // pago-en-mesa: nothing to charge once the hold is freed (avoids an orphan MP order).
    if (p.sessionId !== undefined && !(await ctx.runQuery(internal.pagosOnline.reservaVigente, { recordId: p._id }))) return;
    const token = process.env.MP_ACCESS_TOKEN ?? "";
    const sitio = (process.env.SITE_URL ?? "").replace(/\/+$/, "");
    if (token === "") return fallar("MP_ACCESS_TOKEN no está configurado.");
    if (sitio === "") return fallar("SITE_URL no está configurado.");
    const datos: { titulo: string; ruta: string } | null = await ctx.runQuery(internal.pagosOnline.datosPedido, { recordId: p.orderId });
    if (datos === null) return fallar("El pedido no admite pago online.");
    // pago-en-mesa T10 (L16): a table payment lives 15 minutes; take-away and viandas keep 30.
    const duracionMs = p.sessionId !== undefined ? VENCE_MESA_MS : VENCE_MS;
    const venceEn = Date.now() + duracionMs;
    try {
      const orden = await crearOrdenMp({
        token,
        idempotencyKey: p.idempotencyKey,
        externalReference: p.externalReference,
        titulo: datos.titulo,
        // pago-en-mesa: a table payment charges its tip too (kept apart in our books).
        monto: p.monto + (p.propina ?? 0),
        backUrl: `${sitio}${datos.ruta}`,
        duracionMs,
      });
      await ctx.runMutation(internal.pagosOnline.preferenciaCreada, {
        paymentId: p._id,
        mpOrderId: orden.id,
        checkoutUrl: orden.checkoutUrl,
        venceEn,
      });
    } catch (err) {
      // MpApiError messages never carry the token; anything else is reported generically.
      return fallar(err instanceof MpApiError ? err.message : "No se pudo crear la orden de Mercado Pago.");
    }
  },
});

/**
 * `created` → `pending` with its order, checkout and expiry; the expiry is scheduled at `venceEn`.
 * Name kept (L23 c would call it `ordenCreada`): `_test/coverage.helper.ts` lists it by name and
 * sits outside T9's edit surface.
 */
export const preferenciaCreada = internalWebhookMutation({
  args: { paymentId: v.id("payments"), mpOrderId: v.string(), checkoutUrl: v.string(), venceEn: v.number() },
  handler: async (ctx, args): Promise<void> => {
    const p = await ctx.db.get(args.paymentId);
    if (p === null || p.estado !== "created") return;
    // pago-en-mesa: a table payment is payable while its balance hold is active (never after it was freed).
    if (p.sessionId !== undefined) {
      const hold = p.balanceHoldId === undefined ? null : await ctx.db.get(p.balanceHoldId);
      if (hold?.estado !== "activa") return;
    } else {
      const o = await ctx.db.get(p.orderId);
      // L11 (b): an order that no longer waits keeps its attempt `created` (never payable).
      if (o === null || !esperaPago(o)) return;
    }
    await ctx.db.patch(p._id, {
      estado: "pending",
      mpOrderId: args.mpOrderId,
      checkoutUrl: args.checkoutUrl,
      venceEn: args.venceEn,
      falloPreferencia: undefined,
      actualizadoEn: Date.now(),
    });
    await ctx.scheduler.runAt(args.venceEn, internal.pagosOnline.vencer, { recordId: p._id });
  },
});

/** S8: Mercado Pago (or the config) failed; the attempt stays `created` with the reason (name: see `preferenciaCreada`). */
export const preferenciaFallida = internalWebhookMutation({
  args: { paymentId: v.id("payments"), error: v.string() },
  handler: async (ctx, { paymentId, error }): Promise<void> => {
    const p = await ctx.db.get(paymentId);
    if (p === null || p.estado !== "created") return;
    await ctx.db.patch(p._id, { falloPreferencia: error, actualizadoEn: Date.now() });
  },
});

/**
 * S9 (L23 e): at `venceEn`, reads the attempt's order from Mercado Pago, then expires it. An
 * attempt without `mpOrderId` has nothing to ask about: like a `created` one it is left alone
 * (nothing is released without asking Mercado Pago, ADR-004).
 */
export const vencer = internalRecordAction({
  table: "payments",
  handler: async (ctx): Promise<void> => {
    const p = ctx.record as Doc<"payments">;
    if (p.estado !== "pending" || p.mpOrderId === undefined) return;
    const token = process.env.MP_ACCESS_TOKEN ?? "";
    if (token === "") return;
    let orden: MpOrden;
    try {
      orden = await consultarOrden({ token, orderId: p.mpOrderId });
    } catch {
      return; // Unknown real state: nothing is released (T7 retries).
    }
    await ctx.runMutation(internal.pagosOnline.aplicarVencimiento, { paymentId: p._id, orden });
  },
});

/** Applies what Mercado Pago reported (as if notified, R1 R3 R5), then expires if still due. */
export const aplicarVencimiento = internalWebhookMutation({
  args: { paymentId: v.id("payments"), orden: ordenValidator },
  handler: async (ctx, { paymentId, orden }): Promise<void> => {
    await aplicarPago(ctx, orden);
    await vencerIntento(ctx, paymentId);
  },
});

/**
 * pago-en-mesa T10 (S19): cancels the Mercado Pago order of a pending table payment. Never assumes: it asks
 * Mercado Pago to cancel, then READS the order back (a failed cancel means it may already be charged) and hands
 * the real state to `cancelacionAplicada`, which applies it like any notification (cancelled, or approved through
 * the normal path). If the order cannot be read nothing changes and the diner is told to try again (ADR-004).
 */
export const cancelarOrden = internalRecordAction({
  table: "payments",
  handler: async (ctx): Promise<void> => {
    const p = ctx.record as Doc<"payments">;
    if (p.estado !== "pending" || p.mpOrderId === undefined) return;
    const resolver = async (orden: MpOrden | null, error?: string): Promise<void> => {
      await ctx.runMutation(internal.pagosOnline.cancelacionAplicada, { paymentId: p._id, orden: orden ?? undefined, error });
    };
    const token = process.env.MP_ACCESS_TOKEN ?? "";
    if (token === "") return resolver(null, PAGOS_MESA_ONLINE_MSG.noConfirmado);
    let fallo: string | undefined;
    try {
      await cancelarOrdenMp({ token, orderId: p.mpOrderId, idempotencyKey: `cancelar:${p._id}` });
    } catch {
      fallo = PAGOS_MESA_ONLINE_MSG.noConfirmado; // maybe already charged: the real state decides below
    }
    let orden: MpOrden;
    try {
      orden = await consultarOrden({ token, orderId: p.mpOrderId });
    } catch {
      return resolver(null, PAGOS_MESA_ONLINE_MSG.noConfirmado);
    }
    await resolver(orden, fallo);
  },
});

/**
 * Applies what Mercado Pago reported after a cancel (as if notified: R1 R3 R5; a charged order is approved,
 * a cancelled one is released), then records why it did not end cancelled, if so.
 */
export const cancelacionAplicada = internalWebhookMutation({
  args: { paymentId: v.id("payments"), orden: v.optional(ordenValidator), error: v.optional(v.string()) },
  handler: async (ctx, { paymentId, orden, error }): Promise<void> => {
    if (orden !== undefined) await aplicarPago(ctx, orden);
    const p = await ctx.db.get(paymentId);
    if (p === null || p.cancelacion === undefined) return;
    if (p.estado === "cancelled" || p.estado === "expired" || p.estado === "rejected") return;
    const cobrado = p.estado === "approved" || p.estado === "partially_refunded" || p.estado === "refunded";
    const rechazo = cobrado ? PAGOS_MESA_ONLINE_MSG.cobrado : p.estado === "processing" ? PAGOS_MESA_ONLINE_MSG.procesando : (error ?? PAGOS_MESA_ONLINE_MSG.noConfirmado);
    await ctx.db.patch(p._id, { cancelacion: { en: p.cancelacion.en, rechazo }, actualizadoEn: Date.now() });
  },
});
