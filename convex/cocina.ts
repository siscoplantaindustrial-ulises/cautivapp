import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { getConfiguracion } from "./_lib/configuracion";
import { accessError } from "./_lib/errors";
import { MENSAJES_PAGO_ONLINE, esperaPago } from "./_lib/pagosOrden";
import { type EstadoItem, estadoPorItems, itemsDelPedido, type EstadoPedido } from "./_lib/pedidos";
import { SECTOR_AJENO_MSG, sectoresAsignados } from "./_lib/sectores";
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

const itemDeCola = (i: Doc<"orderItems">) => ({
  _id: i._id,
  nombre: i.nombre,
  cantidad: i.cantidad,
  variantes: variantesSinMontos(i),
  notas: i.notas ?? null,
  estadoPreparacion: i.estadoPreparacion,
  anulado: i.anulado,
  motivoAnulacion: i.motivoAnulacion ?? null,
  agregado: i.agregado === true,
  creadoEn: i._creationTime,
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

    const pedidos = [];
    // pagos-mercadopago L11: an online order waits out of the queue until it is paid.
    for (const order of orders.filter((o) => !esperaPago(o))) {
      const items = (await itemsDelPedido(ctx, order._id)).filter((i) => i.sectores.some((s) => visibles.has(s)));
      if (!items.some(porHacer)) continue;
      pedidos.push({
        _id: order._id,
        canal: order.canal,
        estado: order.estado,
        creadoEn: order._creationTime,
        // usabilidad-personal S5: only the name (never phone or amounts); the data model has no table number.
        cliente: order.takeAway?.nombre ?? order.vianda?.nombre ?? null,
        items: items.map(itemDeCola),
      });
    }
    const { demoraMinutos } = await getConfiguracion(ctx);
    return { sectores, demoraMinutos, pedidos };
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
    return Promise.all(
      delPiso.map(async (order) => ({
        _id: order._id,
        canal: order.canal,
        creadoEn: order._creationTime,
        items: (await itemsDelPedido(ctx, order._id)).map((i) => ({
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
  return null;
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
