import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { audit } from "./_lib/audit";
import { avisarItemAnulado, avisarPedidoNuevo } from "./_lib/avisosPedido";
import { cobrosDelPedido, itemCobrado } from "./_lib/cobros";
import { itemsDeSesion } from "./_lib/comandas";
import { asegurarSesionAbierta, MESAS_MSG } from "./_lib/mesas";
import { descuentoDelPedido } from "./_lib/descuentos";
import { accessError } from "./_lib/errors";
import { encolarAnulacion, encolarComanda } from "./_lib/impresion";
import { MENSAJES_PAGO_ONLINE, esperaPago } from "./_lib/pagosOrden";
import { LIBRE_MSG, asegurarLibreAnulable, cargaLibre, libreDeItem, liberarPromosDeItems, marcaPorLaLibre, prepararCargaMesa } from "./_lib/promosPedido";
import {
  ADMITE_ITEMS,
  AGREGAR_MSG,
  armarItems,
  descuentoPromo,
  type EstadoItem,
  type EstadoPedido,
  estadoPorItems,
  itemInput,
  itemsDelPedido,
  subtotal,
  transicionItemValida,
  transicionValida,
} from "./_lib/pedidos";
import { MENSAJES_VIANDAS } from "./_lib/viandas";
import { OTRO_SECTOR_MSG, rutearItems, sectoresAsignados } from "./_lib/sectores";
import { calcularTotales } from "./_lib/totales";
import { authMutation, authQuery, can, type AuthMutationCtx } from "./_lib/wrappers";

/**
 * Pedidos (docs/features/pedidos-core.md). Staff only for now (L5): customer and public
 * channels (take-away, viandas) reuse `_lib/pedidos.ts`. Amounts are computed in the
 * server; the client never sends them (R1).
 */

const canal = v.union(v.literal("mesa"), v.literal("takeaway"), v.literal("vianda"));

async function getOrder(ctx: Parameters<typeof itemsDelPedido>[0], id: Doc<"orders">["_id"]) {
  const order = await ctx.db.get(id);
  if (order === null) throw accessError("NOT_FOUND");
  // pagos-mercadopago L11: an online order is out of every staff view until it is paid.
  if (esperaPago(order)) throw accessError("CONFLICT", MENSAJES_PAGO_ONLINE.esperandoPago);
  return order;
}

/** RF1: a new order in `pendiente` with its items; all or nothing. */
export const crear = authMutation({
  args: { canal, items: v.array(itemInput) },
  permission: "orders.create",
  handler: async (ctx, args) => {
    const items = await rutearItems(ctx, await armarItems(ctx, args.items, Date.now()));
    const id = await ctx.db.insert("orders", { canal: args.canal, estado: "pendiente", creadoPor: ctx.user._id });
    for (const item of items) await ctx.db.insert("orderItems", { ...item, orderId: id });
    // avisos S4: enqueued only; the send is scheduled and never reverts the order (R3, R4).
    await avisarPedidoNuevo(ctx, { _id: id, canal: args.canal }, items);
    return { id };
  },
});

/**
 * RF2: more items on an open mesa order, validated like a new order; all or nothing. promo-libre (ADR-013): `libres` loads the
 * libre item and an item with `porLaLibre` goes out at $0 under a libre of the table's session.
 */
export const agregarItems = authMutation({
  args: { orderId: v.id("orders"), items: v.array(v.object({ ...itemInput.fields, ...marcaPorLaLibre })), libres: v.optional(v.array(cargaLibre)) },
  permission: "orders.create",
  handler: async (ctx, args) => {
    const order = await getOrder(ctx, args.orderId);
    if (order.canal !== "mesa") throw accessError("CONFLICT", AGREGAR_MSG.soloMesa);
    if (!ADMITE_ITEMS.includes(order.estado)) throw accessError("CONFLICT", AGREGAR_MSG.cerrado);
    const ahora = Date.now();
    const libres = args.libres ?? [];
    const entradas = args.items.map((i) => ({ productId: i.productId, opciones: i.opciones, cantidad: i.cantidad, notas: i.notas, media: i.media }));
    const armados = libres.length > 0 && entradas.length === 0 ? [] : await rutearItems(ctx, await armarItems(ctx, entradas, ahora));
    // promos S5: an order of a table session is the mesa channel; one without a session never gets promos (nor a libre).
    let items = armados;
    let itemsLibre: typeof armados = [];
    if (order.sessionId === undefined) {
      if (libres.length > 0 || args.items.some((i) => i.porLaLibre === true)) throw accessError("CONFLICT", LIBRE_MSG.sinLibre);
    } else {
      const carga = await prepararCargaMesa(ctx, order.sessionId, armados, args.items.map((i) => i.porLaLibre === true), libres, ahora);
      items = carga.items;
      itemsLibre = carga.libres;
    }
    const itemIds: Id<"orderItems">[] = [];
    for (const item of [...items, ...itemsLibre]) itemIds.push(await ctx.db.insert("orderItems", { ...item, orderId: order._id, agregado: true }));
    await encolarComanda(ctx, order._id, itemIds);
    return null;
  },
});

/**
 * Viandas orders carry their cupo (R5) and are managed from `viandasPanel`: the generic
 * order mutations must not move or cancel them. Checked before any write.
 */
function noEsVianda(order: Doc<"orders">) {
  if (order.vianda !== undefined) throw accessError("CONFLICT", MENSAJES_VIANDAS.gestionarDesdeViandas);
}

/**
 * §8: order transitions, split by permission so each wrapper declares it: the floor
 * accepts and delivers (`orders.create`), the kitchen prepares (`orders.prepare`).
 */
async function moverPedido(ctx: AuthMutationCtx, orderId: Id<"orders">, estado: EstadoPedido) {
  const order = await getOrder(ctx, orderId);
  noEsVianda(order);
  await asegurarSesionAbierta(ctx.db, order);
  if (!transicionValida(order.canal, order.estado, estado)) throw accessError("INVALID_TRANSITION");
  // The items follow the whole order: marked ready its unfinished items are ready (K3), delivered
  // its ready items are delivered (M6), so the table screens never offer a stale action.
  const desde: readonly EstadoItem[] | null =
    estado === "listo" ? ["pendiente", "en_preparacion"] : estado === "entregado" ? ["listo"] : null;
  if (desde !== null) {
    for (const item of await itemsDelPedido(ctx, order._id)) {
      if (!item.anulado && desde.includes(item.estadoPreparacion)) {
        await ctx.db.patch(item._id, { estadoPreparacion: estado === "listo" ? "listo" : "entregado" });
      }
    }
  }
  await ctx.db.patch(order._id, { estado });
  return null;
}

export const atenderPedido = authMutation({
  args: { orderId: v.id("orders"), estado: v.union(v.literal("aceptado"), v.literal("entregado")) },
  permission: "orders.create",
  handler: (ctx, args) => moverPedido(ctx, args.orderId, args.estado),
});

export const prepararPedido = authMutation({
  args: { orderId: v.id("orders"), estado: v.union(v.literal("en_preparacion"), v.literal("listo")) },
  permission: "orders.prepare",
  handler: (ctx, args) => {
    // S14: a whole order spans sectors, so only a member without assigned sectors moves it.
    if (sectoresAsignados(ctx.membership) !== null) throw accessError("FORBIDDEN", OTRO_SECTOR_MSG);
    return moverPedido(ctx, args.orderId, args.estado);
  },
});

/** cocina-y-barra R3 + L3: after an item moves or is voided, the order follows its items. */
async function seguirItems(ctx: AuthMutationCtx, order: Doc<"orders">) {
  const estado = estadoPorItems(order.estado, await itemsDelPedido(ctx, order._id), order.canal);
  if (estado !== order.estado) await ctx.db.patch(order._id, { estado });
}

/** §8: item transitions; a voided item or a cancelled order does not move. */
async function moverItem(ctx: AuthMutationCtx, itemId: Id<"orderItems">, estado: EstadoItem) {
  const item = await ctx.db.get(itemId);
  if (item === null) throw accessError("NOT_FOUND");
  const order = await getOrder(ctx, item.orderId);
  await asegurarSesionAbierta(ctx.db, order);
  if (item.anulado || order.estado === "cancelado" || !transicionItemValida(item.estadoPreparacion, estado)) {
    throw accessError("INVALID_TRANSITION");
  }
  await ctx.db.patch(item._id, { estadoPreparacion: estado });
  await seguirItems(ctx, order);
  return null;
}

export const prepararItem = authMutation({
  args: { itemId: v.id("orderItems"), estado: v.union(v.literal("en_preparacion"), v.literal("listo")) },
  permission: "orders.prepare",
  handler: async (ctx, args) => {
    // S14: a member with assigned sectors prepares only items routed to one of them.
    const asignados = sectoresAsignados(ctx.membership);
    if (asignados !== null) {
      const item = await ctx.db.get(args.itemId);
      if (item !== null && !item.sectores.some((s) => asignados.has(s))) {
        throw accessError("FORBIDDEN", OTRO_SECTOR_MSG);
      }
    }
    return moverItem(ctx, args.itemId, args.estado);
  },
});

export const entregarItem = authMutation({
  args: { itemId: v.id("orderItems") },
  permission: "orders.create",
  handler: (ctx, args) => moverItem(ctx, args.itemId, "entregado"),
});

/**
 * RF4 + §7: the order with its items. Amounts (prices, subtotals, totals) are shown only
 * to who sells or cancels (`orders.create` or `orders.cancel`); the kitchen, which only
 * reads and prepares, gets the same order without any amount.
 */
export const obtener = authQuery({
  args: { orderId: v.id("orders") },
  permission: "orders.read",
  handler: async (ctx, args) => {
    const order = await getOrder(ctx, args.orderId);
    const items = await itemsDelPedido(ctx, order._id);
    const conMontos = can(ctx, "orders.create") || can(ctx, "orders.cancel");
    const base = {
      _id: order._id,
      canal: order.canal,
      estado: order.estado,
      creadoEn: order._creationTime,
      motivoCancelacion: order.motivoCancelacion ?? null,
    };
    const itemSinMontos = (i: Doc<"orderItems">) => ({
      _id: i._id,
      nombre: i.nombre,
      descripcion: i.descripcion ?? null,
      variantes: i.variantes.map((x) => ({ grupo: x.grupo, opcion: x.opcion })),
      cantidad: i.cantidad,
      notas: i.notas ?? null,
      sectores: i.sectores,
      estadoPreparacion: i.estadoPreparacion,
      anulado: i.anulado,
      motivoAnulacion: i.motivoAnulacion ?? null,
      ...(i.libre === undefined ? {} : { libre: libreDeItem(i) }),
    });
    if (!conMontos) return { ...base, items: items.map(itemSinMontos) };
    const { cobrado, devuelto } = await cobrosDelPedido(ctx, order._id);
    // descuentos-puntuales S5: the share of the session's discounts on this order (mesa orders only).
    const descuento =
      order.sessionId === undefined ? 0 : await descuentoDelPedido(ctx.db, order, await itemsDeSesion(ctx.db, order.sessionId));
    const promos = items.filter((i) => !i.anulado).reduce((a, i) => a + descuentoPromo(i), 0);
    return {
      ...base,
      items: items.map((i) => ({
        ...itemSinMontos(i),
        variantes: i.variantes.map((x) => ({ grupo: x.grupo, opcion: x.opcion, precioAdicional: x.precioAdicional })),
        precioUnitario: i.precioUnitario,
        subtotal: subtotal(i),
        // promos RF2: the promo applied to the item (staff only: this branch carries amounts).
        ...(i.promo === undefined ? {} : { promo: { nombre: i.promo.nombre, tipo: i.promo.tipo, valor: i.promo.valor, descuento: descuentoPromo(i) } }),
      })),
      totales: calcularTotales({
        items: items.map((i) => ({ subtotal: subtotal(i), anulado: i.anulado })),
        // promos S4: the promo money of the live items plus the staff discounts over the price with promo.
        descuentos: descuento + promos > 0 ? [{ tipo: "monto", valor: descuento + promos }] : [],
        cobrado,
        devuelto,
      }),
    };
  },
});

const MOTIVO_MSG = "Indicá el motivo.";
const COBRADO_MSG = "Registrá la devolución antes de anular un ítem cobrado.";
const MOTIVO_MAX = 500;
const CANCELABLES: readonly EstadoPedido[] = ["pendiente", "aceptado", "en_preparacion"];

/** R5: the motivo is trimmed, mandatory and at most 500 characters; checked before any write. */
function motivoValido(motivo: string): string {
  const limpio = motivo.trim();
  if (limpio === "") throw accessError("INVALID_INPUT", MOTIVO_MSG);
  if (limpio.length > MOTIVO_MAX) throw accessError("INVALID_INPUT", MESAS_MSG.motivoLargo);
  return limpio;
}

const vistaItem = (i: Doc<"orderItems">, anulado: boolean) => ({
  anulado,
  nombre: i.nombre,
  cantidad: i.cantidad,
  precioUnitario: i.precioUnitario,
  estadoPreparacion: i.estadoPreparacion,
});

/**
 * Voids one live item: marks it, gives back its promo uses, moves the order with its items, enqueues
 * the aviso and audits (RF3/R5/R6). The one path of a manual void and of the auto-void on table close.
 */
export async function anularItemVivo(ctx: AuthMutationCtx, order: Doc<"orders">, item: Doc<"orderItems">, motivo: string) {
  await ctx.db.patch(item._id, { anulado: true, motivoAnulacion: motivo });
  await encolarAnulacion(ctx, item);
  // promos S6 S8: its bonified units come back and the 2x1 pairs of the session are recomputed.
  await liberarPromosDeItems(ctx, [item]);
  await seguirItems(ctx, order);
  // comandas-mozo R3: enqueued only; the aviso never reverts the void.
  await avisarItemAnulado(ctx, order, item, ctx.user._id);
  await audit(ctx, {
    accion: "orderItems.void",
    entidad: "orderItems",
    id: item._id,
    antes: vistaItem(item, false),
    despues: vistaItem(item, true),
    motivo,
  });
}

/** RF3/R5/R6: void one item (any preparation state) with motivo and audit; never deleted. */
export const anularItem = authMutation({
  args: { itemId: v.id("orderItems"), motivo: v.string() },
  permission: "orders.cancel",
  handler: async (ctx, args) => {
    const motivo = motivoValido(args.motivo);
    const item = await ctx.db.get(args.itemId);
    if (item === null) throw accessError("NOT_FOUND");
    const order = await getOrder(ctx, item.orderId);
    await asegurarSesionAbierta(ctx.db, order);
    if (item.anulado || order.estado === "cancelado") throw accessError("INVALID_TRANSITION");
    if (await itemCobrado(ctx, item._id)) throw accessError("CONFLICT", COBRADO_MSG);
    await asegurarLibreAnulable(ctx, [item]);
    await anularItemVivo(ctx, order, item, motivo);
    return null;
  },
});

/** RF3/R5/S23: cancel the order (no charge): every live item is voided with the same motivo. */
export const cancelar = authMutation({
  args: { orderId: v.id("orders"), motivo: v.string() },
  permission: "orders.cancel",
  handler: async (ctx, args) => {
    const motivo = motivoValido(args.motivo);
    const order = await getOrder(ctx, args.orderId);
    noEsVianda(order);
    if (!CANCELABLES.includes(order.estado)) throw accessError("INVALID_TRANSITION");
    const vivos = (await itemsDelPedido(ctx, order._id)).filter((i) => !i.anulado);
    for (const item of vivos) {
      if (await itemCobrado(ctx, item._id)) throw accessError("CONFLICT", COBRADO_MSG);
    }
    await asegurarLibreAnulable(ctx, vivos);
    for (const item of vivos) {
      await ctx.db.patch(item._id, { anulado: true, motivoAnulacion: motivo });
      await encolarAnulacion(ctx, item);
    }
    await ctx.db.patch(order._id, { estado: "cancelado", motivoCancelacion: motivo });
    await liberarPromosDeItems(ctx, vivos);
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
