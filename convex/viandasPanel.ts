import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { audit } from "./_lib/audit";
import { getConfiguracion } from "./_lib/configuracion";
import { accessError } from "./_lib/errors";
import { pedidoCobrado } from "./_lib/cobros";
import { MENSAJES_PAGO_ONLINE, cobrarAlEntregar, esperaPago, medioManualValidator } from "./_lib/pagosOrden";
import { transicionValida } from "./_lib/pedidos";
import { motivoValido } from "./_lib/takeawayPedido";
import { MENSAJES_VIANDAS, fechaValida, getViandas, instanteEn } from "./_lib/viandas";
import { authMutation, authQuery, can, requirePermission, type AuthMutationCtx } from "./_lib/wrappers";

/**
 * Panel backend of the daily vianda list (docs/features/viandas.md S5, S12, S14): the
 * day's orders with totals (R6), `listo`, delivered and charged, and staff cancel before
 * the cierre (R2) freeing the cupo (R5). Reading needs `orders.read`; the amounts only for
 * who sells or cancels, like `takeawayPanel:cola`.
 */

/** A vianda order of the panel; anything else (or a missing id) is NOT_FOUND. */
async function pedidoVianda(ctx: AuthMutationCtx, orderId: Id<"orders">) {
  const order = await ctx.db.get(orderId);
  if (order === null || order.vianda === undefined) throw accessError("NOT_FOUND");
  // pagos-mercadopago L11: hidden from the panel until its online payment is approved.
  if (esperaPago(order)) throw accessError("CONFLICT", MENSAJES_PAGO_ONLINE.esperandoPago);
  return { order, vianda: order.vianda };
}

/** S5: the day's orders (by pickup franja, then creation) and the totals of the live ones. */
export const lista = authQuery({
  args: { fecha: v.string() },
  permission: "orders.read",
  handler: async (ctx, { fecha }) => {
    if (!fechaValida(fecha)) throw accessError("INVALID_INPUT", MENSAJES_VIANDAS.fechaInvalida);
    const conMontos = can(ctx, "orders.create") || can(ctx, "orders.cancel");
    const { cierre, retiro } = await getViandas(ctx);
    const orders = (
      await ctx.db
        .query("orders")
        .withIndex("by_vianda_fecha", (q) => q.eq("vianda.fecha", fecha))
        .collect()
    )
      // pagos-mercadopago L11: an online order waits out of the panel until it is paid.
      .filter((o) => !esperaPago(o))
      .sort((a, b) => a.vianda!.franja.desde.localeCompare(b.vianda!.franja.desde) || a._creationTime - b._creationTime);

    const pedidos = await Promise.all(orders.map(async (order: Doc<"orders">) => {
      const p = order.vianda!;
      return {
        _id: order._id,
        nombre: p.nombre,
        telefono: p.telefono,
        plato: p.plato,
        ...(p.guarnicion === undefined ? {} : { guarnicion: p.guarnicion }),
        cantidad: p.cantidad,
        franja: p.franja,
        pago: p.pago,
        estado: order.estado,
        ...(order.motivoCancelacion === undefined ? {} : { motivoCancelacion: order.motivoCancelacion }),
        cobrado: await pedidoCobrado(ctx, order),
        creadoEn: order._creationTime,
        ...(conMontos ? { total: p.precioUnitario * p.cantidad } : {}),
      };
    }));

    // R6: totals over non-cancelled orders only, per plato then guarnición (order of first
    // appearance). A plato without guarnición adds to its total and to no guarnición.
    const totales: { plato: string; cantidad: number; guarniciones: { guarnicion: string; cantidad: number }[] }[] = [];
    for (const p of pedidos.filter((x) => x.estado !== "cancelado")) {
      let fila = totales.find((t) => t.plato === p.plato);
      if (fila === undefined) {
        fila = { plato: p.plato, cantidad: 0, guarniciones: [] };
        totales.push(fila);
      }
      fila.cantidad += p.cantidad;
      if (p.guarnicion === undefined) continue;
      const g = fila.guarniciones.find((x) => x.guarnicion === p.guarnicion);
      if (g === undefined) fila.guarniciones.push({ guarnicion: p.guarnicion, cantidad: p.cantidad });
      else g.cantidad += p.cantidad;
    }
    return { fecha, cierre, retiro, pedidos, totales };
  },
});

/** S12: the kitchen marks an `aceptado` order `listo`. */
export const marcarListo = authMutation({
  args: { orderId: v.id("orders") },
  permission: "orders.prepare",
  handler: async (ctx, args) => {
    const { order } = await pedidoVianda(ctx, args.orderId);
    if (!transicionValida(order.canal, order.estado, "listo")) throw accessError("INVALID_TRANSITION");
    await ctx.db.patch(order._id, { estado: "listo" });
    return null;
  },
});

/**
 * S12 + pagos S6: `listo` → `entregado` (like take-away): `medio` is required unless the order
 * was paid online, and a manual payment is recorded (`payments.register` is needed too).
 */
export const entregarYCobrar = authMutation({
  args: { orderId: v.id("orders"), medio: v.optional(medioManualValidator) },
  permission: "orders.cancel",
  handler: async (ctx, args) => {
    if (args.medio !== undefined) requirePermission(ctx, "payments.register");
    const { order } = await pedidoVianda(ctx, args.orderId);
    if (!transicionValida(order.canal, order.estado, "entregado")) throw accessError("INVALID_TRANSITION");
    await cobrarAlEntregar(ctx, order, args.medio);
    await ctx.db.patch(order._id, { estado: "entregado" });
    return null;
  },
});

/** S7 S12: staff cancels an `aceptado` order with motivo before the cierre (R2), freeing the cupo (R5). */
export const cancelar = authMutation({
  args: { orderId: v.id("orders"), motivo: v.string() },
  permission: "orders.cancel",
  handler: async (ctx, args) => {
    const motivo = motivoValido(args.motivo);
    const { order, vianda } = await pedidoVianda(ctx, args.orderId);
    if (order.estado !== "aceptado") throw accessError("INVALID_TRANSITION");
    const { zonaHoraria } = await getConfiguracion(ctx);
    const { cierre } = await getViandas(ctx);
    if (Date.now() >= instanteEn(vianda.fecha, cierre, zonaHoraria)) {
      throw accessError("CONFLICT", MENSAJES_VIANDAS.cancelarCerrado);
    }
    await ctx.db.patch(order._id, { estado: "cancelado", motivoCancelacion: motivo });
    const plato = await ctx.db.get(vianda.platoId);
    if (plato !== null) await ctx.db.patch(plato._id, { reservados: Math.max(0, plato.reservados - vianda.cantidad) });
    await audit(ctx, {
      accion: "orders.cancel",
      entidad: "orders",
      id: order._id,
      antes: { estado: order.estado },
      despues: { estado: "cancelado" },
      motivo,
    });
    return null;
  },
});
