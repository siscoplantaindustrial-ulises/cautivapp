import { v } from "convex/values";
import type { MutationCtx } from "./_generated/server";
import { audit } from "./_lib/audit";
import { avisarPedidoNuevo } from "./_lib/avisosPedido";
import { DEFAULT_CONFIGURACION, getConfiguracion } from "./_lib/configuracion";
import { accessError } from "./_lib/errors";
import {
  MENSAJES_PAGO_ONLINE,
  assertCancelableSinProcesando,
  cancelarPedidoImpago,
  esperaPago,
  estadoPagoOnline,
  iniciarPagoOnline,
  pagadoOnline,
  pagoOnlineDisponible,
  pasarAPagarEnElLocal,
} from "./_lib/pagosOrden";
import { armarItems, itemInput, itemsDelPedido, subtotal } from "./_lib/pedidos";
import { rutearItems } from "./_lib/sectores";
import {
  MENSAJES_TAKE_AWAY,
  type TakeAway,
  abiertoEn,
  franjasDeRetiro,
  getTakeAway,
  resolverRetiro,
  validarConfigTakeAway,
} from "./_lib/takeaway";
import {
  EN_COLA,
  LIMITE_SIN_PAGAR,
  MENSAJES_PEDIDO_TAKE_AWAY,
  normalizarNombre,
  normalizarRedSocial,
  normalizarTelefono,
  nuevoToken,
  pedidoRepetido,
  pedidoPorToken,
  sinPagarAbiertos,
} from "./_lib/takeawayPedido";
import { authMutation, authQuery, publicMutation, publicQuery } from "./_lib/wrappers";

/**
 * Take away settings (docs/features/take-away.md S4, S9). The public `estado` tells the
 * customer whether an order can be confirmed now and which pickup franjas are offered;
 * the panel reads and edits the settings (L4: horario and minutes need `settings.manage`,
 * pause and resume need `orders.cancel`).
 */

/** Public: open now, paused, preparación (for "lo antes posible") and pickup franjas. */
export const estado = publicQuery({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const { zonaHoraria, cierreDia } = await getConfiguracion(ctx);
    const cfg = await getTakeAway(ctx);
    return {
      abierto: !cfg.pausado && abiertoEn(now, zonaHoraria, cfg.horario),
      pausado: cfg.pausado,
      preparacionMinutos: cfg.preparacionMinutos,
      franjas: franjasDeRetiro(now, zonaHoraria, cierreDia, cfg),
    };
  },
});

/** Panel: the take away settings. */
export const configuracion = authQuery({
  args: {},
  permission: "orders.read",
  handler: async (ctx) => getTakeAway(ctx),
});

/** Writes the take away settings, creating the settings row with the bar defaults if missing. */
async function escribir(ctx: MutationCtx, cambios: Partial<TakeAway>) {
  const row = await ctx.db.query("configuracion").first();
  const antes = await getTakeAway(ctx);
  const takeAway = { ...antes, ...cambios };
  let id;
  if (row === null) id = await ctx.db.insert("configuracion", { ...DEFAULT_CONFIGURACION, takeAway });
  else {
    await ctx.db.patch(row._id, { takeAway });
    id = row._id;
  }
  return { id, antes, despues: takeAway };
}

export const guardarConfiguracion = authMutation({
  args: {
    horario: v.array(v.object({ dia: v.number(), desde: v.string(), hasta: v.string() })),
    preparacionMinutos: v.number(),
    anticipacionMinutos: v.number(),
  },
  permission: "settings.manage",
  handler: async (ctx, args) => {
    const error = validarConfigTakeAway(args);
    if (error !== null) throw accessError("INVALID_INPUT", error);
    const { id, antes, despues } = await escribir(ctx, {
      horario: args.horario.map(({ dia, desde, hasta }) => ({ dia, desde, hasta })),
      preparacionMinutos: args.preparacionMinutos,
      anticipacionMinutos: args.anticipacionMinutos,
    });
    await audit(ctx, { accion: "configuracion.takeAway", entidad: "configuracion", id, antes, despues });
  },
});

/**
 * S1 S3 S4 S5: a customer confirms a take away order, without an account. Pago al retirar:
 * the order enters the queue as `pendiente` right away (R2). Pago online (pagos-mercadopago
 * L11): the order waits out of the queue until its payment is approved, and its checkout
 * attempt is opened here. Everything is validated here
 * (the caller is anonymous); prices come from the carta (`armarItems`). Returns only the
 * tracking token (R4). All or nothing.
 */
export const confirmar = publicMutation({
  args: {
    items: v.array(itemInput),
    nombre: v.string(),
    telefono: v.optional(v.string()),
    redSocial: v.optional(v.string()),
    retiro: v.union(v.object({ tipo: v.literal("lo_antes_posible") }), v.object({ tipo: v.literal("franja"), en: v.number() })),
    pago: v.optional(v.union(v.literal("al_retirar"), v.literal("online"))),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const pago = args.pago ?? "al_retirar";
    if (pago === "online" && !pagoOnlineDisponible()) throw accessError("CONFLICT", MENSAJES_PAGO_ONLINE.noDisponible);
    const nombre = normalizarNombre(args.nombre);
    if (nombre === null) throw accessError("INVALID_INPUT", MENSAJES_PEDIDO_TAKE_AWAY.nombre);
    // Phone and social user are both optional; what is given must be valid.
    const telefonoDado = (args.telefono ?? "").trim() !== "";
    const telefono = telefonoDado ? normalizarTelefono(args.telefono!) : undefined;
    if (telefono === null) throw accessError("INVALID_INPUT", MENSAJES_PEDIDO_TAKE_AWAY.telefono);
    const redSocial = normalizarRedSocial(args.redSocial);
    if (redSocial === null) throw accessError("INVALID_INPUT", MENSAJES_PEDIDO_TAKE_AWAY.redSocial);

    const { zonaHoraria, cierreDia } = await getConfiguracion(ctx);
    const retiro = resolverRetiro(now, zonaHoraria, cierreDia, await getTakeAway(ctx), args.retiro);
    if (!retiro.ok) {
      throw accessError(retiro.mensaje === MENSAJES_TAKE_AWAY.franjaInvalida ? "INVALID_INPUT" : "CONFLICT", retiro.mensaje);
    }
    const armados = await armarItems(ctx, args.items, now);
    // C2: a double tap returns the order just created instead of a second one.
    const repetido = await pedidoRepetido(ctx, now, {
      telefono,
      pago,
      loAntesPosible: args.retiro.tipo === "lo_antes_posible",
      retiroEn: retiro.retiroEn,
      items: armados,
    });
    if (repetido?.takeAway !== undefined) return { token: repetido.takeAway.token };
    if (telefono !== undefined && (await sinPagarAbiertos(ctx, telefono)) >= LIMITE_SIN_PAGAR) throw accessError("CONFLICT", MENSAJES_PEDIDO_TAKE_AWAY.limite);

    const items = await rutearItems(ctx, armados);
    const token = nuevoToken();
    const id = await ctx.db.insert("orders", {
      canal: "takeaway",
      estado: "pendiente",
      takeAway: { token, nombre, ...(telefono === undefined ? {} : { telefono }), ...(redSocial === undefined ? {} : { redSocial }), retiroEn: retiro.retiroEn, loAntesPosible: args.retiro.tipo === "lo_antes_posible", pago },
    });
    for (const item of items) await ctx.db.insert("orderItems", { ...item, orderId: id });
    // avisos S4: enqueued only; the send never reverts the order. An online order is
    // announced when its payment is approved.
    if (pago === "online") await iniciarPagoOnline(ctx, (await ctx.db.get(id))!);
    else await avisarPedidoNuevo(ctx, { _id: id, canal: "takeaway" }, items);
    return { token };
  },
});

/**
 * S6 S7 R4: the customer's tracking page, live. Only the order of that token, and only
 * what the customer needs: state, pickup, items, total to pay at pickup and how many take
 * away orders are ahead in the queue. Never the phone, name or token. Unknown or altered
 * token → null ("no encontrado").
 */
export const seguimiento = publicQuery({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const order = await pedidoPorToken(ctx, args.token);
    if (order === null || order.takeAway === undefined) return null;
    const cancelado = order.estado === "cancelado";
    const items = (await itemsDelPedido(ctx, order._id)).filter((i) => cancelado || !i.anulado);
    let pedidosAntes = 0;
    if (EN_COLA.includes(order.estado) && !esperaPago(order)) {
      for (const estado of EN_COLA) {
        const enEstado = await ctx.db
          .query("orders")
          .withIndex("by_estado", (q) => q.eq("estado", estado))
          .collect();
        pedidosAntes += enEstado.filter((o) => o.canal === "takeaway" && !esperaPago(o) && o._creationTime < order._creationTime).length;
      }
    }
    return {
      estado: order.estado,
      retiroEn: order.takeAway.retiroEn,
      loAntesPosible: order.takeAway.loAntesPosible,
      motivoCancelacion: order.motivoCancelacion ?? null,
      pago: order.takeAway.pago,
      pagoOnline: await estadoPagoOnline(ctx, order),
      pedidosAntes,
      total: items.filter((i) => !i.anulado).reduce((a, i) => a + subtotal(i), 0),
      items: items.map((i) => ({
        nombre: i.nombre,
        variantes: i.variantes.map((x) => `${x.grupo}: ${x.opcion}`),
        cantidad: i.cantidad,
        notas: i.notas ?? null,
        subtotal: subtotal(i),
      })),
    };
  },
});

/** S10: the customer cancels while the bar has not accepted yet; items are voided too. */
export const cancelarPorCliente = publicMutation({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const order = await pedidoPorToken(ctx, args.token);
    if (order === null) throw accessError("NOT_FOUND");
    // pagos-mercadopago L11 (e): a paid order is cancelled by the bar (refund, T6).
    if (pagadoOnline(order) && order.estado !== "cancelado") throw accessError("CONFLICT", MENSAJES_PAGO_ONLINE.yaPagado);
    if (order.estado === "cancelado") throw accessError("INVALID_TRANSITION", MENSAJES_PEDIDO_TAKE_AWAY.yaCancelado);
    await assertCancelableSinProcesando(ctx, order);
    if (order.estado !== "pendiente") throw accessError("INVALID_TRANSITION", MENSAJES_PEDIDO_TAKE_AWAY.noCancelable);
    await cancelarPedidoImpago(ctx, order, MENSAJES_PEDIDO_TAKE_AWAY.canceladoPorCliente);
    return null;
  },
});

/** pagos-mercadopago S3: (re)opens the checkout of an online order still waiting for its payment. */
export const pagarOnline = publicMutation({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const order = await pedidoPorToken(ctx, args.token);
    if (order === null) throw accessError("NOT_FOUND");
    await iniciarPagoOnline(ctx, order);
    return null;
  },
});

/** pagos-mercadopago S8: the customer pays at pickup instead; the order enters the queue. */
export const pagarEnElLocal = publicMutation({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const order = await pedidoPorToken(ctx, args.token);
    if (order === null) throw accessError("NOT_FOUND");
    await pasarAPagarEnElLocal(ctx, order);
    return null;
  },
});

/** S9: pause or resume take away. */
export const cambiarPausa = authMutation({
  args: { pausado: v.boolean() },
  permission: "orders.cancel",
  handler: async (ctx, args) => {
    const { id, antes, despues } = await escribir(ctx, { pausado: args.pausado });
    await audit(ctx, {
      accion: "configuracion.takeAwayPausa",
      entidad: "configuracion",
      id,
      antes: { pausado: antes.pausado },
      despues: { pausado: despues.pausado },
    });
  },
});
