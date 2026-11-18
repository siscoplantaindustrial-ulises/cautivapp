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
