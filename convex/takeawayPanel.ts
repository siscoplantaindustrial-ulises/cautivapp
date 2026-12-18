import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { audit } from "./_lib/audit";
import { devolverPagosPorRechazo } from "./_lib/devoluciones";
import { getConfiguracion } from "./_lib/configuracion";
import { accessError } from "./_lib/errors";
import { MENSAJES_PAGO_ONLINE, cobrarAlEntregar, esperaPago, medioManualValidator } from "./_lib/pagosOrden";
import { itemsDelPedido, subtotal, transicionValida } from "./_lib/pedidos";
import { ABIERTOS, cierreAnterior, motivoValido } from "./_lib/takeawayPedido";
import { authMutation, authQuery, can, internalIdentityMutation, requirePermission, type AuthMutationCtx } from "./_lib/wrappers";

/**
 * Take away panel backend (docs/features/take-away.md S7, S8, S10, S11): the queue by state,
 * accept, reject with motivo, deliver and collect, and the R5 end-of-day review flag. The
 * panel permission is `orders.cancel` (L4); reading the queue needs `orders.read`.
 */

/** A take away order of the panel; anything else is not a take away order. */
async function pedidoTakeAway(ctx: AuthMutationCtx, orderId: Id<"orders">) {
  const order = await ctx.db.get(orderId);
  if (order === null) throw accessError("NOT_FOUND");
  if (order.canal !== "takeaway" || order.takeAway === undefined) throw accessError("INVALID_TRANSITION");
  // pagos-mercadopago L11: hidden from the panel until its online payment is approved.
  if (esperaPago(order)) throw accessError("CONFLICT", MENSAJES_PAGO_ONLINE.esperandoPago);
  return { order, takeAway: order.takeAway };
}

/** S7 S10: the bar accepts a `pendiente` order. */
export const aceptar = authMutation({
  args: { orderId: v.id("orders") },
  permission: "orders.cancel",
  handler: async (ctx, args) => {
    const { order } = await pedidoTakeAway(ctx, args.orderId);
    if (!transicionValida(order.canal, order.estado, "aceptado")) throw accessError("INVALID_TRANSITION");
    await ctx.db.patch(order._id, { estado: "aceptado" });
    await audit(ctx, {
      accion: "orders.accept",
      entidad: "orders",
      id: order._id,
      antes: { estado: order.estado },
      despues: { estado: "aceptado" },
    });
    return null;
  },
});

/**
 * S7 S10: the bar rejects with a motivo, only from `pendiente`; an order flagged for review
 * (R5) can be rejected from any open state. Live items are voided; audited like `orders:cancelar`.
 * Paid online (S9, blindaje-qa): the payment is refunded in full by Mercado Pago through the
 * same refund path as Pagos (`devolverPagosPorRechazo`), and audited.
 */
export const rechazar = authMutation({
  args: { orderId: v.id("orders"), motivo: v.string() },
  permission: "orders.cancel",
  handler: async (ctx, args) => {
    const motivo = motivoValido(args.motivo);
    const { order, takeAway } = await pedidoTakeAway(ctx, args.orderId);
    const permitido = order.estado === "pendiente" || (takeAway.revision === true && ABIERTOS.includes(order.estado));
    if (!permitido) throw accessError("INVALID_TRANSITION");
    for (const item of await itemsDelPedido(ctx, order._id)) {
      if (!item.anulado) await ctx.db.patch(item._id, { anulado: true, motivoAnulacion: motivo });
    }
    await ctx.db.patch(order._id, { estado: "cancelado", motivoCancelacion: motivo });
    await audit(ctx, {
      accion: "orders.cancel",
      entidad: "orders",
      id: order._id,
      antes: { estado: order.estado },
      despues: { estado: "cancelado" },
      motivo,
    });
    await devolverPagosPorRechazo(ctx, order._id, motivo);
    return null;
  },
});

/**
 * S8 + pagos S6: `listo` → `entregado`. Unless the order was paid online, `medio` is required
 * and a manual payment is recorded (`payments.register` is needed too); see `cobrarAlEntregar`.
 */
export const entregarYCobrar = authMutation({
  args: { orderId: v.id("orders"), medio: v.optional(medioManualValidator) },
  permission: "orders.cancel",
  handler: async (ctx, args) => {
    if (args.medio !== undefined) requirePermission(ctx, "payments.register");
    const { order } = await pedidoTakeAway(ctx, args.orderId);
    if (!transicionValida(order.canal, order.estado, "entregado")) throw accessError("INVALID_TRANSITION");
    await cobrarAlEntregar(ctx, order, args.medio);
    await ctx.db.patch(order._id, { estado: "entregado" });
    return null;
  },
});

const COLA = ["pendiente", "aceptado", "en_preparacion", "listo"] as const;

/**
 * S8: open take away orders by state (oldest first) and, in `revision`, the ones flagged by
 * R5 (they stay in their state too, with `revision: true`). The total is only for who sells
 * or cancels, like `orders:obtener`; the phone is there because staff may need to call.
 */
export const cola = authQuery({
  args: {},
  permission: "orders.read",
  handler: async (ctx) => {
    const conMontos = can(ctx, "orders.create") || can(ctx, "orders.cancel");
    const vista = async (order: Doc<"orders">) => {
      const ta = order.takeAway!;
      const items = (await itemsDelPedido(ctx, order._id)).filter((i) => !i.anulado);
      return {
        _id: order._id,
        estado: order.estado,
        nombre: ta.nombre,
        telefono: ta.telefono ?? null,
        redSocial: ta.redSocial ?? null,
        retiroEn: ta.retiroEn,
        loAntesPosible: ta.loAntesPosible,
        creadoEn: order._creationTime,
        revision: ta.revision === true,
        pago: ta.pago,
        items: items.map((i) => ({
          nombre: i.nombre,
          variantes: i.variantes.map((x) => `${x.grupo}: ${x.opcion}`),
          cantidad: i.cantidad,
          notas: i.notas ?? null,
        })),
        ...(conMontos ? { total: items.reduce((a, i) => a + subtotal(i), 0) } : {}),
      };
    };
    const out = { pendiente: [], aceptado: [], en_preparacion: [], listo: [], revision: [] } as Record<
      (typeof COLA)[number] | "revision",
      Awaited<ReturnType<typeof vista>>[]
    >;
    for (const estado of COLA) {
      const orders = await ctx.db
        .query("orders")
        .withIndex("by_estado", (q) => q.eq("estado", estado))
        .collect();
      for (const order of orders.filter((o) => o.canal === "takeaway" && o.takeAway !== undefined && !esperaPago(o)).sort((a, b) => a._creationTime - b._creationTime)) {
        const entrada = await vista(order);
        out[estado].push(entrada);
        if (entrada.revision) out.revision.push(entrada);
      }
    }
    out.revision.sort((a, b) => a.creadoEn - b.creadoEn);
    return out;
  },
});

/**
 * S11 R5 (cron every 15 minutes): an open take away order whose pickup is before the end of
 * the latest bar day (`cierreDia` in the bar zone) is flagged for review. Idempotent.
 */
export const marcarRevision = internalIdentityMutation({
  args: {},
  handler: async (ctx) => {
    const { zonaHoraria, cierreDia } = await getConfiguracion(ctx);
    const corte = cierreAnterior(Date.now(), zonaHoraria, cierreDia);
    for (const estado of COLA) {
      const orders = await ctx.db
        .query("orders")
        .withIndex("by_estado", (q) => q.eq("estado", estado))
        .collect();
      for (const o of orders) {
        if (o.canal !== "takeaway" || o.takeAway === undefined || o.takeAway.revision === true || esperaPago(o)) continue;
        if (o.takeAway.retiroEn < corte) await ctx.db.patch(o._id, { takeAway: { ...o.takeAway, revision: true } });
      }
    }
    return null;
  },
});
