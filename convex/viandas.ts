import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import { getConfiguracion } from "./_lib/configuracion";
import { accessError } from "./_lib/errors";
import {
  MENSAJES_PAGO_ONLINE,
  assertCancelableSinProcesando,
  cancelarPedidoImpago,
  estadoPagoOnline,
  iniciarPagoOnline,
  pagadoOnline,
  pagoOnlineDisponible,
  pasarAPagarEnElLocal,
} from "./_lib/pagosOrden";
import { normalizarTelefono, nuevoToken } from "./_lib/takeawayPedido";
import { CANTIDAD_MAX, MENSAJES_VIANDAS, diasPedibles, etiquetaDia, getViandas, instanteEn } from "./_lib/viandas";
import { type CustomerMutationCtx, customerMutation, customerQuery, publicQuery } from "./_lib/wrappers";

/**
 * Customer side of viandas (docs/features/viandas.md S3, S6, S7, S8, S9, S12, S13). The
 * menus are public; ordering, cancelling and "my orders" need a customer account (R1).
 * A vianda order is created `aceptado` (§8) and takes the plato's cupo in the same
 * transaction (R3); cancelling before the day's cierre gives it back (R5).
 */

const menuDe = (ctx: QueryCtx, fecha: string) =>
  ctx.db
    .query("viandaMenus")
    .withIndex("by_fecha", (q) => q.eq("fecha", fecha))
    .unique();

const platosDe = async (ctx: QueryCtx, menu: Doc<"viandaMenus">) =>
  (await ctx.db
    .query("viandaPlatos")
    .withIndex("by_menu", (q) => q.eq("menuId", menu._id))
    .collect()).sort((a, b) => a.orden - b.orden);

/** Before the (single, configured) cierre of the day `fecha`. */
const abierto = (now: number, zona: string, cierre: string, fecha: string) => now < instanteEn(fecha, cierre, zona);

/**
 * S13: the first orderable day after `fecha` that is still open and has a plato with cupo
 * left, named for the customer; null when there is none.
 */
async function proximoDia(ctx: QueryCtx, now: number, zona: string, cierre: string, fecha: string): Promise<string | null> {
  for (const otro of diasPedibles(now, zona)) {
    if (otro <= fecha) continue;
    const menu = await menuDe(ctx, otro);
    if (menu === null || !abierto(now, zona, cierre, otro)) continue;
    if ((await platosDe(ctx, menu)).some((p) => p.reservados < p.cupo)) return etiquetaDia(otro);
  }
  return null;
}

async function conflicto(ctx: QueryCtx, now: number, zona: string, cierre: string, fecha: string, mensaje: string) {
  return accessError("CONFLICT", `${mensaje} ${MENSAJES_VIANDAS.proximoDia(await proximoDia(ctx, now, zona, cierre, fecha))}`);
}

/** Public: today's and tomorrow's menus with platos, guarniciones and viandas left. */
export const menus = publicQuery({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const { zonaHoraria } = await getConfiguracion(ctx);
    const { cierre, retiro } = await getViandas(ctx);
    const out = [];
    for (const fecha of diasPedibles(now, zonaHoraria)) {
      const menu = await menuDe(ctx, fecha);
      if (menu === null) continue;
      const platos = await platosDe(ctx, menu);
      if (platos.length === 0) continue;
      out.push({
        fecha,
        etiqueta: etiquetaDia(fecha),
        abierto: abierto(now, zonaHoraria, cierre, fecha),
        cierre,
        retiro,
        platos: platos.map((p) => ({
          _id: p._id,
          nombre: p.nombre,
          ...(p.descripcion === undefined ? {} : { descripcion: p.descripcion }),
          precio: p.precio,
          guarniciones: p.guarniciones,
          disponibles: Math.max(0, p.cupo - p.reservados),
        })),
      });
    }
    return out;
  },
});

/**
 * S3: orders a vianda (R1–R4). Returns the order's token. Pago online (pagos-mercadopago
 * L11): the cupo is held while the order waits for its payment; the checkout opens here.
 */
export const pedir = customerMutation({
  args: {
    platoId: v.id("viandaPlatos"),
    guarnicion: v.optional(v.string()),
    cantidad: v.number(),
    telefono: v.optional(v.string()),
    pago: v.optional(v.union(v.literal("al_retirar"), v.literal("online"))),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const pago = args.pago ?? "al_retirar";
    if (pago === "online" && !pagoOnlineDisponible()) throw accessError("CONFLICT", MENSAJES_PAGO_ONLINE.noDisponible);
    const { zonaHoraria } = await getConfiguracion(ctx);
    const { cierre, retiro } = await getViandas(ctx);
    if (!Number.isSafeInteger(args.cantidad) || args.cantidad < 1 || args.cantidad > CANTIDAD_MAX) {
      throw accessError("INVALID_INPUT", MENSAJES_VIANDAS.cantidadInvalida);
    }
    const plato = await ctx.db.get(args.platoId);
    const menu = plato === null ? null : await ctx.db.get(plato.menuId);
    if (plato === null || menu === null) throw accessError("NOT_FOUND");
    if (!diasPedibles(now, zonaHoraria).includes(menu.fecha)) throw accessError("CONFLICT", MENSAJES_VIANDAS.fueraDeVentana);
    if (!abierto(now, zonaHoraria, cierre, menu.fecha)) throw await conflicto(ctx, now, zonaHoraria, cierre, menu.fecha, MENSAJES_VIANDAS.cerrado);

    // R4: the guarnición must be one of the plato's of that day (none when it has none).
    const conGuarnicion = plato.guarniciones.length > 0;
    if (conGuarnicion !== (args.guarnicion !== undefined) || (conGuarnicion && !plato.guarniciones.includes(args.guarnicion!))) {
      throw accessError("INVALID_INPUT", MENSAJES_VIANDAS.guarnicionAjena);
    }

    const crudo = args.telefono ?? ctx.customer.telefono;
    if (crudo === undefined || crudo.trim() === "") throw accessError("INVALID_INPUT", MENSAJES_VIANDAS.sinTelefono);
    const telefono = normalizarTelefono(crudo);
    if (telefono === null) throw accessError("INVALID_INPUT", MENSAJES_VIANDAS.telefonoInvalido);

    // R3: read and take the cupo in this same transaction; concurrent orders conflict and retry.
    const quedan = plato.cupo - plato.reservados;
    if (quedan <= 0) throw await conflicto(ctx, now, zonaHoraria, cierre, menu.fecha, MENSAJES_VIANDAS.sinCupo(plato.nombre));
    if (args.cantidad > quedan) throw accessError("CONFLICT", MENSAJES_VIANDAS.pocoCupo(quedan));
    await ctx.db.patch(plato._id, { reservados: plato.reservados + args.cantidad });

    const token = nuevoToken();
    const id = await ctx.db.insert("orders", {
      canal: "vianda",
      estado: "aceptado",
      vianda: {
        token,
        customerId: ctx.customer._id,
        nombre: ctx.customer.nombre,
        telefono,
        fecha: menu.fecha,
        franja: { desde: retiro.desde, hasta: retiro.hasta },
        platoId: plato._id,
        plato: plato.nombre,
        ...(args.guarnicion === undefined ? {} : { guarnicion: args.guarnicion }),
        cantidad: args.cantidad,
        precioUnitario: plato.precio,
        pago,
      },
    });
    if (pago === "online") await iniciarPagoOnline(ctx, (await ctx.db.get(id))!);
    return { token };
  },
});

/** Before the day's cierre, an order still `aceptado` can be cancelled. */
function cancelable(now: number, zona: string, cierre: string, order: Doc<"orders">) {
  return order.estado === "aceptado" && order.vianda !== undefined && abierto(now, zona, cierre, order.vianda.fecha);
}

/** The caller's own vianda order of `token`; anyone else's is "not found". */
async function propio(ctx: CustomerMutationCtx, token: string) {
  const order = await ctx.db
    .query("orders")
    .withIndex("by_vianda_token", (q) => q.eq("vianda.token", token))
    .unique();
  if (order === null || order.vianda === undefined || order.vianda.customerId !== ctx.customer._id) throw accessError("NOT_FOUND");
  return order;
}

/** S7: the customer cancels their own order before the cierre (R2), freeing the cupo (R5). */
export const cancelar = customerMutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const order = await propio(ctx, token);
    // pagos-mercadopago L11 (e): a paid order is cancelled by the bar (refund, T6).
    if (pagadoOnline(order) && order.estado !== "cancelado") throw accessError("CONFLICT", MENSAJES_PAGO_ONLINE.yaPagado);
    await assertCancelableSinProcesando(ctx, order);
    if (order.estado !== "aceptado") throw accessError("INVALID_TRANSITION");
    const now = Date.now();
    const { zonaHoraria } = await getConfiguracion(ctx);
    if (!cancelable(now, zonaHoraria, (await getViandas(ctx)).cierre, order)) throw accessError("CONFLICT", MENSAJES_VIANDAS.cancelarCerrado);
    await cancelarPedidoImpago(ctx, order, MENSAJES_VIANDAS.motivoCliente);
    return null;
  },
});

/** pagos-mercadopago S3: (re)opens the checkout of the caller's order still waiting for its payment. */
export const pagarOnline = customerMutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    await iniciarPagoOnline(ctx, await propio(ctx, token));
    return null;
  },
});

/** pagos-mercadopago S8: the caller pays at pickup instead. */
export const pagarEnElLocal = customerMutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    await pasarAPagarEnElLocal(ctx, await propio(ctx, token));
    return null;
  },
});

/** The caller's vianda orders, newest first (the last 30). */
export const misPedidos = customerQuery({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const { zonaHoraria } = await getConfiguracion(ctx);
    const { cierre } = await getViandas(ctx);
    const orders = await ctx.db
      .query("orders")
      .withIndex("by_vianda_customer", (q) => q.eq("vianda.customerId", ctx.customer._id))
      .order("desc")
      .take(30);
    const out = [];
    for (const order of orders) {
      const p = order.vianda!;
      out.push({
        token: p.token,
        fecha: p.fecha,
        franja: p.franja,
        plato: p.plato,
        ...(p.guarnicion === undefined ? {} : { guarnicion: p.guarnicion }),
        cantidad: p.cantidad,
        total: p.precioUnitario * p.cantidad,
        estado: order.estado,
        cancelable: cancelable(now, zonaHoraria, cierre, order) && !pagadoOnline(order),
        pago: p.pago,
        pagoOnline: await estadoPagoOnline(ctx, order),
      });
    }
    return out;
  },
});
