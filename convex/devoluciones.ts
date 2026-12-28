import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { audit } from "./_lib/audit";
import { cancelarPedidoPorDevolucionTotal, devueltoReservado, marcarDevolucionPendiente, nuevaClaveDevolucion, sincronizarEstadoDelPago } from "./_lib/devoluciones";
import { accessError } from "./_lib/errors";
import { consultarOrden, devolverOrden, MpApiError } from "./_lib/mpApi";
import { assertDevolucion } from "./_lib/pagos";
import { programarReciboDevolucion } from "./_lib/recibos";
import { motivoValido } from "./_lib/takeawayPedido";
import { authMutation, authQuery, internalRecordAction, internalRecordQuery, internalWebhookMutation } from "./_lib/wrappers";

/**
 * pagos-mercadopago T6 (S7, RF4, R7): total and partial refunds from the panel.
 * - A refund is its own row that references the payment; the payment is never deleted and
 *   only its `estado`/`actualizadoEn` change.
 * - R7: `devuelto + monto <= cobrado`, where pending refunds reserve their amount.
 * - Manual payments (efectivo/transferencia): the staff returns the money in person, so the
 *   refund is `approved` at once. Mercado Pago payments: the refund is `pending` and an
 *   action asks the API (idempotent by the refund's key); a definitive 4xx rejects it
 *   (releases the amount); network/5xx/missing token keep it `pending` with `error` and
 *   `intentos` + 1 for the reconciliation (T7).
 * - Refunding does NOT clear a payment's `revision` flag: the owner resolves it separately.
 */

const ERROR_MAX = 300;
const REFUNDABLE: readonly Doc<"payments">["estado"][] = ["approved", "partially_refunded"];
const SETTLED: readonly Doc<"payments">["estado"][] = ["approved", "partially_refunded", "refunded"];
const RECIENTES = 50;
const VENTANA = 500;

/**
 * Panel list: payments flagged for review first, then the latest settled ones. Customer-safe
 * label only; never the idempotency key, external reference or checkout URL.
 */
export const lista = authQuery({
  args: {},
  permission: "payments.refund",
  handler: async (ctx) => {
    const recientes = await ctx.db.query("payments").order("desc").take(VENTANA);
    const conRevision = recientes.filter((p) => p.revision !== undefined);
    const resto = recientes.filter((p) => p.revision === undefined && SETTLED.includes(p.estado)).slice(0, RECIENTES);
    const out = [];
    for (const p of [...conRevision, ...resto]) {
      const order = await ctx.db.get(p.orderId);
      const refunds = await ctx.db.query("refunds").withIndex("by_payment", (q) => q.eq("paymentId", p._id)).collect();
      const devuelto = refunds.filter((r) => r.estado !== "rejected").reduce((a, r) => a + r.monto, 0);
      const registradoPor = p.registradoPor === undefined ? null : ((await ctx.db.get(p.registradoPor))?.nombre ?? null);
      const cliente =
        order?.takeAway !== undefined
          ? order.takeAway.nombre
          : order?.vianda !== undefined
            ? `${order.vianda.nombre} · ${order.vianda.plato}`
            : order?.canal === "mesa"
              ? "Pedido de mesa"
              : "Pedido";
      out.push({
        _id: p._id,
        creadoEn: p.creadoEn,
        medio: p.medio,
        monto: p.monto,
        propina: p.propina ?? 0,
        estado: p.estado,
        revision: p.revision?.motivo ?? null,
        revisionCodigo: p.revision?.codigo ?? null,
        registradoPor,
        pedido: { canal: order?.canal ?? null, estado: order?.estado ?? null, cliente },
        devuelto,
        puedeDevolver: REFUNDABLE.includes(p.estado) && devuelto < p.monto,
        devoluciones: refunds
          .map((r) => ({ _id: r._id, monto: r.monto, motivo: r.motivo, estado: r.estado, creadoEn: r.creadoEn }))
          .sort((a, b) => a.creadoEn - b.creadoEn),
      });
    }
    return out;
  },
});

/**
 * panel-mobile-y-pagos S2: staff marks a payment under review as solved. The motivo is mandatory
 * (same rules as a refund); the review is cleared (so the Pagos counter drops) and the audit row
 * keeps the previous review and the actor. A payment with no review is CONFLICT.
 */
export const resolverRevision = authMutation({
  args: { paymentId: v.id("payments"), motivo: v.string() },
  permission: "payments.refund",
  handler: async (ctx, args): Promise<null> => {
    const motivo = motivoValido(args.motivo);
    const pago = await ctx.db.get(args.paymentId);
    if (pago === null) throw accessError("NOT_FOUND");
    if (pago.revision === undefined) throw accessError("CONFLICT", "Este pago no está en revisión.");
    await ctx.db.patch(pago._id, { revision: undefined, actualizadoEn: Date.now() });
    await audit(ctx, {
      accion: "payments.revisionResolve",
      entidad: "payments",
      id: pago._id,
      antes: { estado: pago.estado, revision: pago.revision },
      despues: { estado: pago.estado, revision: null },
      motivo,
    });
    return null;
  },
});

/** S7: refund `monto` cents of a payment, with a motivo. */
export const devolver = authMutation({
  args: { paymentId: v.id("payments"), monto: v.number(), motivo: v.string() },
  permission: "payments.refund",
  handler: async (ctx, args): Promise<{ refundId: string }> => {
    const motivo = motivoValido(args.motivo);
    const pago = await ctx.db.get(args.paymentId);
    if (pago === null) throw accessError("NOT_FOUND");
    if (!REFUNDABLE.includes(pago.estado)) throw accessError("INVALID_TRANSITION");
    const devuelto = await devueltoReservado(ctx, pago._id);
    assertDevolucion({ cobrado: pago.monto, devuelto, monto: args.monto });
    const manual = pago.medio !== "mercadopago";
    if (!manual && (pago.mpPaymentId ?? pago.mpOrderId) === undefined) {
      throw accessError("CONFLICT", "Este pago no tiene un id de Mercado Pago para devolverlo.");
    }
    const now = Date.now();
    const refundId = await ctx.db.insert("refunds", {
      paymentId: pago._id,
      monto: args.monto,
      motivo,
      estado: manual ? "approved" : "pending",
      idempotencyKey: nuevaClaveDevolucion(),
      registradoPor: ctx.user._id,
      // Explicit 0 so the reconciliation range `intentos < 10` never depends on how a missing value sorts.
      intentos: 0,
      creadoEn: now,
      actualizadoEn: now,
    });
    const estado = manual ? await sincronizarEstadoDelPago(ctx, pago._id) : pago.estado;
    // recibo-pdf S10 S12: the receipt of an approved refund is issued apart, so it cannot undo the refund.
    if (manual) await programarReciboDevolucion(ctx, refundId);
    await audit(ctx, {
      accion: "payments.refund",
      entidad: "payments",
      id: pago._id,
      antes: { estado: pago.estado, devuelto },
      despues: { refundId, monto: args.monto, estadoDevolucion: manual ? "approved" : "pending", estado, medio: pago.medio },
      motivo,
    });
    if (estado === "refunded") await cancelarPedidoPorDevolucionTotal(ctx, pago._id, motivo);
    if (!manual) await ctx.scheduler.runAfter(0, internal.devoluciones.enviar, { recordId: refundId });
    return { refundId };
  },
});

/**
 * What the sender needs from the payment of a refund (L23 f): the Mercado Pago order (`mpPaymentId`,
 * else `mpOrderId`), its transaction, and whether this refund is the whole payment with no other
 * refund (non-rejected) on it: only then the order is refunded without naming a transaction.
 */
export const datosDePago = internalRecordQuery({
  table: "refunds",
  handler: async (ctx) => {
    const r = ctx.record as Doc<"refunds">;
    const p = await ctx.db.get(r.paymentId);
    if (p === null) return null;
    const otros = (await ctx.db.query("refunds").withIndex("by_payment", (q) => q.eq("paymentId", p._id)).collect()).filter(
      (o) => o._id !== r._id && o.estado !== "rejected",
    );
    return {
      orderId: p.mpPaymentId ?? p.mpOrderId ?? null,
      transaccionId: p.mpTransaccionId ?? null,
      total: otros.length === 0 && r.monto === p.monto,
    };
  },
});

/** Sends a `pending` refund to Mercado Pago (idempotent by the refund's own key). */
export const enviar = internalRecordAction({
  table: "refunds",
  handler: async (ctx): Promise<void> => {
    const r = ctx.record as Doc<"refunds">;
    if (r.estado !== "pending") return;
    const fallar = async (error: string): Promise<void> => {
      await ctx.runMutation(internal.devoluciones.fallida, { refundId: r._id, error: error.slice(0, ERROR_MAX) });
    };
    const token = process.env.MP_ACCESS_TOKEN ?? "";
    if (token === "") return fallar("MP_ACCESS_TOKEN no está configurado.");
    const datos: { orderId: string | null; transaccionId: string | null; total: boolean } | null = await ctx.runQuery(
      internal.devoluciones.datosDePago,
      { recordId: r._id },
    );
    if (datos === null || datos.orderId === null) {
      return void (await ctx.runMutation(internal.devoluciones.rechazada, { refundId: r._id, error: "El pago no tiene un id de Mercado Pago." }));
    }
    try {
      // A partial refund names the transaction (PAY…); a payment that never stored it reads the order first.
      let transaccionId = datos.transaccionId;
      if (!datos.total && transaccionId === null) {
        transaccionId = (await consultarOrden({ token, orderId: datos.orderId })).transaccionId;
        if (transaccionId === null) return fallar("No se encontró la transacción de Mercado Pago para devolver.");
      }
      const res = await devolverOrden({
        token,
        orderId: datos.orderId,
        idempotencyKey: r.idempotencyKey,
        transaccion: datos.total || transaccionId === null ? undefined : { id: transaccionId, monto: r.monto },
      });
      await ctx.runMutation(internal.devoluciones.aprobada, { refundId: r._id, mpRefundId: res.id });
    } catch (err) {
      // MpApiError messages never carry the token; anything else is reported generically.
      if (err instanceof MpApiError) {
        // Definitive only when Mercado Pago surely refused this request; a 409 (same key in
        // flight), 401/403 (credentials) or 408/429 may still refund, so they stay pending (no
        // amount released, no double refund).
        const definitivo = err.status !== undefined && err.status >= 400 && err.status < 500 && !TRANSITORIOS.has(err.status);
        if (definitivo) return void (await ctx.runMutation(internal.devoluciones.rechazada, { refundId: r._id, error: err.message.slice(0, ERROR_MAX) }));
        return fallar(err.message);
      }
      return fallar("No se pudo enviar la devolución a Mercado Pago.");
    }
  },
});

const TRANSITORIOS = new Set([401, 403, 408, 409, 429]);

/** Mercado Pago confirmed: `approved` with its id, and the payment follows (idempotent). */
export const aprobada = internalWebhookMutation({
  args: { refundId: v.id("refunds"), mpRefundId: v.string() },
  handler: async (ctx, { refundId, mpRefundId }): Promise<void> => {
    const r = await ctx.db.get(refundId);
    if (r === null || r.estado !== "pending") return;
    await ctx.db.patch(refundId, { estado: "approved", mpRefundId, error: undefined, actualizadoEn: Date.now() });
    await programarReciboDevolucion(ctx, refundId);
    const antes = (await ctx.db.get(r.paymentId))?.estado;
    const estado = await sincronizarEstadoDelPago(ctx, r.paymentId);
    // L30: only an app refund confirmed by Mercado Pago that completes the total cancels the open order.
    if (estado === "refunded" && antes !== "refunded") await cancelarPedidoPorDevolucionTotal(ctx, r.paymentId, r.motivo);
  },
});

/** A definitive Mercado Pago rejection: `rejected`, which releases the reserved amount. */
export const rechazada = internalWebhookMutation({
  args: { refundId: v.id("refunds"), error: v.string() },
  handler: async (ctx, { refundId, error }): Promise<void> => {
    const r = await ctx.db.get(refundId);
    if (r === null || r.estado !== "pending") return;
    await ctx.db.patch(refundId, { estado: "rejected", error, actualizadoEn: Date.now() });
    await marcarDevolucionPendiente(ctx, r.paymentId, error);
  },
});

/** Network/5xx/config failure: stays `pending` with the reason and `intentos` + 1 (T7 retries). */
export const fallida = internalWebhookMutation({
  args: { refundId: v.id("refunds"), error: v.string() },
  handler: async (ctx, { refundId, error }): Promise<void> => {
    const r = await ctx.db.get(refundId);
    if (r === null || r.estado !== "pending") return;
    await ctx.db.patch(refundId, { error, intentos: (r.intentos ?? 0) + 1, actualizadoEn: Date.now() });
    await marcarDevolucionPendiente(ctx, r.paymentId, error);
  },
});
