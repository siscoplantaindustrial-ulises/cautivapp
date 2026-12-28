import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { getConfiguracion, SECTOR_POR_DEFECTO } from "./_lib/configuracion";
import { accessError } from "./_lib/errors";
import { asegurarSesionAbierta } from "./_lib/mesas";
import { MENSAJES_PAGO_ONLINE, esperaPago } from "./_lib/pagosOrden";
import { libreDeItem } from "./_lib/promosPedido";
import { type EstadoItem, estadoPorItems, itemsDelPedido, type EstadoPedido } from "./_lib/pedidos";
import { SECTOR_AJENO_MSG, sectoresAsignados } from "./_lib/sectores";
import { estaDisponible } from "./_lib/tiempo";
import { authMutation, authQuery, type AuthMutationCtx } from "./_lib/wrappers";

/**
 * Cocina y barra (docs/features/cocina-y-barra.md). The kitchen reads its queue here;
 * the floor reads the orders ready to deliver. R1: no response here carries an amount,
 * whoever asks; the views below pick their fields one by one.
 */

/** L3: everything created enters the queue; `listo` orders move to the ready indicator. */
const EN_COLA: readonly EstadoPedido[] = ["pendiente", "aceptado", "en_preparacion"];

const porAntiguedad = (a: Doc<"orders">, b: Doc<"orders">) => a._creationTime - b._creationTime;

const variantesSinMontos = (i: Doc<"orderItems">) => i.variantes.map((x) => ({ grupo: x.grupo, opcion: x.opcion }));

const itemDeCola = (i: Doc<"orderItems">, agotados: ReadonlySet<string>) => ({
  _id: i._id,
  // "Se terminó": what to mark sold out, and whether it already is.
  productId: i.productId ?? null,
  agotado: i.productId !== undefined && agotados.has(i.productId),
  nombre: i.nombre,
  cantidad: i.cantidad,
  variantes: variantesSinMontos(i),
  notas: i.notas ?? null,
  estadoPreparacion: i.estadoPreparacion,
  anulado: i.anulado,
  motivoAnulacion: i.motivoAnulacion ?? null,
  agregado: i.agregado === true,
  creadoEn: i._creationTime,
  // promo-libre: "por la libre" items carry the label; the libre item itself never reaches the queue (see `cola`).
  libre: libreDeItem(i),
});

const porHacer = (i: Doc<"orderItems">) =>
  !i.anulado && (i.estadoPreparacion === "pendiente" || i.estadoPreparacion === "en_preparacion");

/**
 * RF1 + S14: the queue of one sector (or of every sector the member prepares). An order
 * is in a sector's queue while it has a live item of that sector still to prepare; its
 * items of that sector are all shown, voided ones included (RF3).
 */
export const cola = authQuery({
  args: { sectorId: v.optional(v.id("productionSectors")) },
  permission: "orders.prepare",
  handler: async (ctx, args) => {
    const asignados = sectoresAsignados(ctx.membership);
    if (args.sectorId !== undefined && asignados !== null && !asignados.has(args.sectorId)) {
      throw accessError("FORBIDDEN", SECTOR_AJENO_MSG);
    }
    const sectores = (await ctx.db.query("productionSectors").collect())
      .filter((s) => asignados === null || asignados.has(s._id))
      .map((s) => ({ _id: s._id, nombre: s.nombre }));
    const visibles = new Set<string>(args.sectorId !== undefined ? [args.sectorId] : sectores.map((s) => s._id));

    const orders: Doc<"orders">[] = [];
    for (const estado of EN_COLA) {
      orders.push(...(await ctx.db.query("orders").withIndex("by_estado", (q) => q.eq("estado", estado)).collect()));
    }
    orders.sort(porAntiguedad);

    // K5 K6: an item whose sectors are gone (or that has none, a legacy order) goes to the default
    // sector; with no default either it is still shown to whoever sees every sector.
    const existentes = new Set<string>((await ctx.db.query("productionSectors").collect()).map((s) => s._id));
    const porDefecto =
      (await ctx.db.query("productionSectors").withIndex("by_nombre", (q) => q.eq("nombre", SECTOR_POR_DEFECTO)).first())?._id ?? null;
    const veTodo = args.sectorId === undefined && asignados === null;
    const enSector = (i: Doc<"orderItems">) => {
      const propios = i.sectores.filter((s) => existentes.has(s));
      if (propios.length > 0) return propios.some((s) => visibles.has(s));
      return porDefecto === null ? veTodo : visibles.has(porDefecto);
    };

    const pedidos = [];
    // pagos-mercadopago L11: an online order waits out of the queue until it is paid.
    for (const order of orders.filter((o) => !esperaPago(o))) {
      // S7 (blindaje-qa): the orders of a closed table are not cooked; closing voids what was unprepared.
      if (order.sessionId !== undefined && (await ctx.db.get(order.sessionId))?.estado !== "abierta") continue;
      // promo-libre: the libre item (rol `cobro`) is a charge, nothing to prepare.
      const items = (await itemsDelPedido(ctx, order._id)).filter((i) => i.libre?.rol !== "cobro").filter(enSector);
      if (!items.some(porHacer)) continue;
      const sesion = order.sessionId === undefined ? null : await ctx.db.get(order.sessionId);
      const mesa = sesion === null ? null : await ctx.db.get(sesion.tableId);
      pedidos.push({
        _id: order._id,
        canal: order.canal,
        estado: order.estado,
        creadoEn: order._creationTime,
        // modo-offline: when the waiter took it, if it waited without connection (the kitchen may already know it by word).
        tomadaEn: order.tomadaEn ?? null,
        // The table number of a mesa order (K2); usabilidad-personal S5: the customer's name only (never phone or amounts).
        mesa: mesa?.numero ?? null,
        // The screen groups the comandas of one table by its open session.
        sessionId: order.sessionId ?? null,
        cliente: order.takeAway?.nombre ?? order.vianda?.nombre ?? null,
        items,
      });
    }
    const agotados = new Set<string>();
    const ahora = Date.now();
    for (const id of new Set(pedidos.flatMap((p) => p.items.flatMap((i) => i.productId ?? [])))) {
      const producto = await ctx.db.get(id);
      if (producto !== null && !estaDisponible(producto, ahora)) agotados.add(id);
    }
    const { demoraMinutos } = await getConfiguracion(ctx);
    return {
      sectores,
      demoraMinutos,
      pedidos: pedidos.map((p) => ({ ...p, items: p.items.map((i) => itemDeCola(i, agotados)) })),
    };
  },
});

/** S6: orders ready and not delivered yet, oldest first, for the floor and the counter. */
export const listosParaEntregar = authQuery({
  args: {},
  permission: "orders.create",
  handler: async (ctx) => {
    const orders = await ctx.db
      .query("orders")
      .withIndex("by_estado", (q) => q.eq("estado", "listo"))
      .collect();
    // Viandas have no items and are handed over from the viandas panel.
    const delPiso = orders.filter((o) => o.vianda === undefined && !esperaPago(o)).sort(porAntiguedad);
    // M5: a table that already closed has nothing left to hand over.
    const abiertas: { order: Doc<"orders">; mesa: Doc<"tables"> | null }[] = [];
    for (const order of delPiso) {
      const sesion = order.sessionId === undefined ? null : await ctx.db.get(order.sessionId);
      if (order.sessionId !== undefined && sesion?.estado !== "abierta") continue;
      abiertas.push({ order, mesa: sesion === null ? null : await ctx.db.get(sesion.tableId) });
    }
    return Promise.all(
      abiertas.map(async ({ order, mesa }) => ({
        _id: order._id,
        canal: order.canal,
        // Where to take it: the table number, or the take away customer's name (never phone or amounts).
        mesa: mesa?.numero ?? null,
        cliente: order.takeAway?.nombre ?? null,
        creadoEn: order._creationTime,
        // K4: what was already delivered is not offered again.
        items: (await itemsDelPedido(ctx, order._id)).filter((i) => i.estadoPreparacion !== "entregado").map((i) => ({
          _id: i._id,
          nombre: i.nombre,
          cantidad: i.cantidad,
          anulado: i.anulado,
        })),
      })),
    );
  },
});

/**
 * usabilidad-personal S4: one order, one write. Moves every live item of the order that is
 * in one of `desde` to `hacia`, skipping voided and already-done items. A member with
 * assigned sectors only moves items of those sectors; `sectorId` narrows it to one sector
 * (what the card shows). The order follows its items like in `orders:prepararItem`.
 */
async function moverTodo(
  ctx: AuthMutationCtx,
  args: { orderId: Id<"orders">; sectorId?: Id<"productionSectors"> },
  desde: readonly EstadoItem[],
  hacia: EstadoItem,
) {
  const asignados = sectoresAsignados(ctx.membership);
  if (args.sectorId !== undefined && asignados !== null && !asignados.has(args.sectorId)) {
    throw accessError("FORBIDDEN", SECTOR_AJENO_MSG);
  }
  const order = await ctx.db.get(args.orderId);
  if (order === null) throw accessError("NOT_FOUND");
  if (esperaPago(order)) throw accessError("CONFLICT", MENSAJES_PAGO_ONLINE.esperandoPago);
  await asegurarSesionAbierta(ctx.db, order);
  if (order.estado === "cancelado") throw accessError("INVALID_TRANSITION");
  const items = await itemsDelPedido(ctx, order._id);
  const alcance = (i: Doc<"orderItems">) =>
    (args.sectorId === undefined || i.sectores.includes(args.sectorId)) &&
    (asignados === null || i.sectores.some((s) => asignados.has(s)));
  const aMover = items.filter((i) => !i.anulado && desde.includes(i.estadoPreparacion) && alcance(i));
  if (aMover.length === 0) throw accessError("INVALID_TRANSITION");
  for (const item of aMover) await ctx.db.patch(item._id, { estadoPreparacion: hacia });
  const movidos = new Set<string>(aMover.map((i) => i._id));
  const nuevoEstado = estadoPorItems(
    order.estado,
    items.map((i) => (movidos.has(i._id) ? { ...i, estadoPreparacion: hacia } : i)),
    order.canal,
  );
  if (nuevoEstado !== order.estado) await ctx.db.patch(order._id, { estado: nuevoEstado });
  // What moved and where it was, so the screen can undo exactly this (`deshacerListo`).
  return aMover.map((i) => ({ itemId: i._id, estado: i.estadoPreparacion as "pendiente" | "en_preparacion" }));
}

const argsTodo = { orderId: v.id("orders"), sectorId: v.optional(v.id("productionSectors")) };

export const empezarTodo = authMutation({
  args: argsTodo,
  permission: "orders.prepare",
  handler: (ctx, args) => moverTodo(ctx, args, ["pendiente"], "en_preparacion"),
});

export const todoListo = authMutation({
  args: argsTodo,
  permission: "orders.prepare",
  handler: (ctx, args) => moverTodo(ctx, args, ["pendiente", "en_preparacion"], "listo"),
});

export const DESHACER_MSG = "Ya no se puede deshacer: el pedido se entregó o se anuló.";

/**
 * "Deshacer" of a mistaken "Listo": the items of ONE order go back to where they were. All or nothing, and only while they
 * are still `listo` (delivered or voided ones do not come back). The order leaves `listo` for `en_preparacion`.
 */
export const deshacerListo = authMutation({
  args: {
    items: v.array(v.object({ itemId: v.id("orderItems"), estado: v.union(v.literal("pendiente"), v.literal("en_preparacion")) })),
  },
  permission: "orders.prepare",
  handler: async (ctx, args) => {
    const asignados = sectoresAsignados(ctx.membership);
    const items: { item: Doc<"orderItems">; estado: EstadoItem }[] = [];
    for (const { itemId, estado } of args.items) {
      const item = await ctx.db.get(itemId);
      if (item === null) throw accessError("NOT_FOUND");
      if (asignados !== null && !item.sectores.some((s) => asignados.has(s))) throw accessError("FORBIDDEN", SECTOR_AJENO_MSG);
      if (item.anulado || item.estadoPreparacion !== "listo") throw accessError("INVALID_TRANSITION", DESHACER_MSG);
      items.push({ item, estado });
    }
    if (items.length === 0 || items.some((x) => x.item.orderId !== items[0].item.orderId)) throw accessError("INVALID_INPUT");
    const order = await ctx.db.get(items[0].item.orderId);
    if (order === null) throw accessError("NOT_FOUND");
    await asegurarSesionAbierta(ctx.db, order);
    if (order.estado !== "listo" && order.estado !== "en_preparacion") throw accessError("INVALID_TRANSITION", DESHACER_MSG);
    for (const { item, estado } of items) await ctx.db.patch(item._id, { estadoPreparacion: estado });
    if (order.estado === "listo") await ctx.db.patch(order._id, { estado: "en_preparacion" });
    return null;
  },
});
