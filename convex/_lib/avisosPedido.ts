import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { encolarAviso } from "./avisos";
import { effectivePermissions } from "./permissions";
import { sectoresAsignados } from "./sectores";

const CANAL: Record<Doc<"orders">["canal"], string> = {
  mesa: "Mesa",
  takeaway: "Take away",
  vianda: "Vianda",
};

/**
 * avisos S4 + L7: active members who prepare (`orders.prepare`) and whose assigned
 * sectors include one of the order's sectors; no sectors assigned = every sector.
 */
async function preparadoresDe(ctx: Pick<QueryCtx, "db">, sectores: Set<string>) {
  const users: Id<"users">[] = [];
  for (const m of await ctx.db.query("memberships").collect()) {
    if (m.estado !== "activa" || m.userId === undefined) continue;
    const role = await ctx.db.get(m.roleId);
    if (role === null || !effectivePermissions(role, m).has("orders.prepare")) continue;
    const propios = sectoresAsignados(m);
    if (propios === null || [...sectores].some((s) => propios.has(s))) users.push(m.userId);
  }
  return users;
}

/**
 * comandas-mozo S9 R3: an item voided while `en_preparacion` warns the preparers of its
 * sectors, except the member who voided it. A pending item was not started and a ready one
 * is already done, so neither warns. R5: place and item only, never amounts.
 */
export async function avisarItemAnulado(
  ctx: MutationCtx,
  order: Pick<Doc<"orders">, "canal" | "sessionId">,
  item: Pick<Doc<"orderItems">, "_id" | "sectores" | "estadoPreparacion" | "nombre" | "cantidad">,
  autor: Id<"users">,
) {
  if (item.estadoPreparacion !== "en_preparacion") return;
  const sesion = order.sessionId === undefined ? null : await ctx.db.get(order.sessionId);
  const mesa = sesion === null ? null : await ctx.db.get(sesion.tableId);
  const lugar = mesa === null ? CANAL[order.canal] : `Mesa ${mesa.numero}`;
  const destinatarios = (await preparadoresDe(ctx, new Set(item.sectores))).filter((u) => u !== autor);
  await encolarAviso(
    ctx,
    {
      clave: `item.anulado:${item._id}`,
      titulo: "Ítem anulado",
      cuerpo: `${lugar} · ${item.cantidad}× ${item.nombre}`,
      url: "/cocina",
    },
    destinatarios,
  );
}

/**
 * "Pedido nuevo" to the staff of the order's sectors. R5: the text carries only the
 * channel and the item count, never amounts, names or notes.
 */
export async function avisarPedidoNuevo(
  ctx: MutationCtx,
  order: Pick<Doc<"orders">, "_id" | "canal">,
  items: Pick<Doc<"orderItems">, "sectores">[],
) {
  const sectores = new Set<string>(items.flatMap((i) => i.sectores));
  const n = items.length;
  await encolarAviso(
    ctx,
    {
      clave: `pedido.nuevo:${order._id}`,
      titulo: "Pedido nuevo",
      cuerpo: `${CANAL[order.canal]} · ${n} ${n === 1 ? "ítem" : "ítems"}`,
      url: "/cocina",
    },
    await preparadoresDe(ctx, sectores),
  );
}
