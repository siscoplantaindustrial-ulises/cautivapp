import { v } from "convex/values";
import type { MutationCtx } from "./_generated/server";
import { avisarPedidoNuevo } from "./_lib/avisosPedido";
import { DEFAULT_CONFIGURACION, getConfiguracion } from "./_lib/configuracion";
import { accessError } from "./_lib/errors";
import { armarItems, itemInput } from "./_lib/pedidos";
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
  LIMITE_SIN_PAGAR,
  MENSAJES_PEDIDO_TAKE_AWAY,
  normalizarNombre,
  normalizarTelefono,
  nuevoToken,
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
  const takeAway = { ...(await getTakeAway(ctx)), ...cambios };
  if (row === null) await ctx.db.insert("configuracion", { ...DEFAULT_CONFIGURACION, takeAway });
  else await ctx.db.patch(row._id, { takeAway });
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
    await escribir(ctx, {
      horario: args.horario.map(({ dia, desde, hasta }) => ({ dia, desde, hasta })),
      preparacionMinutos: args.preparacionMinutos,
      anticipacionMinutos: args.anticipacionMinutos,
    });
  },
});

/**
 * S1 S3 S4 S5: a customer confirms a take away order, without an account. Pago al retirar:
 * the order enters the queue as `pendiente` right away (R2). Everything is validated here
 * (the caller is anonymous); prices come from the carta (`armarItems`). Returns only the
 * tracking token (R4). All or nothing.
 */
export const confirmar = publicMutation({
  args: {
    items: v.array(itemInput),
    nombre: v.string(),
    telefono: v.string(),
    retiro: v.union(v.object({ tipo: v.literal("lo_antes_posible") }), v.object({ tipo: v.literal("franja"), en: v.number() })),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const nombre = normalizarNombre(args.nombre);
    if (nombre === null) throw accessError("INVALID_INPUT", MENSAJES_PEDIDO_TAKE_AWAY.nombre);
    const telefono = normalizarTelefono(args.telefono);
    if (telefono === null) throw accessError("INVALID_INPUT", MENSAJES_PEDIDO_TAKE_AWAY.telefono);

    const { zonaHoraria, cierreDia } = await getConfiguracion(ctx);
    const retiro = resolverRetiro(now, zonaHoraria, cierreDia, await getTakeAway(ctx), args.retiro);
    if (!retiro.ok) {
      throw accessError(retiro.mensaje === MENSAJES_TAKE_AWAY.franjaInvalida ? "INVALID_INPUT" : "CONFLICT", retiro.mensaje);
    }
    if ((await sinPagarAbiertos(ctx, telefono)) >= LIMITE_SIN_PAGAR) throw accessError("CONFLICT", MENSAJES_PEDIDO_TAKE_AWAY.limite);

    const items = await rutearItems(ctx, await armarItems(ctx, args.items, now));
    const token = nuevoToken();
    const id = await ctx.db.insert("orders", {
      canal: "takeaway",
      estado: "pendiente",
      takeAway: { token, nombre, telefono, retiroEn: retiro.retiroEn, loAntesPosible: args.retiro.tipo === "lo_antes_posible", pago: "al_retirar" },
    });
    for (const item of items) await ctx.db.insert("orderItems", { ...item, orderId: id });
    // avisos S4: enqueued only; the send never reverts the order.
    await avisarPedidoNuevo(ctx, { _id: id, canal: "takeaway" }, items);
    return { token };
  },
});

/** S9: pause or resume take away. */
export const cambiarPausa = authMutation({
  args: { pausado: v.boolean() },
  permission: "orders.cancel",
  handler: async (ctx, args) => {
    await escribir(ctx, { pausado: args.pausado });
  },
});
