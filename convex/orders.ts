import { v } from "convex/values";
import { armarItems, itemInput } from "./_lib/pedidos";
import { authMutation } from "./_lib/wrappers";

/**
 * Pedidos (docs/features/pedidos-core.md). Staff only for now (L5): customer and public
 * channels (take-away, viandas) reuse `_lib/pedidos.ts`. Amounts are computed in the
 * server; the client never sends them (R1).
 */

const canal = v.union(v.literal("mesa"), v.literal("takeaway"), v.literal("vianda"));

/** RF1: a new order in `pendiente` with its items; all or nothing. */
export const crear = authMutation({
  args: { canal, items: v.array(itemInput) },
  permission: "orders.create",
  handler: async (ctx, args) => {
    const items = await armarItems(ctx, args.items, Date.now());
    const id = await ctx.db.insert("orders", { canal: args.canal, estado: "pendiente", creadoPor: ctx.user._id });
    for (const item of items) await ctx.db.insert("orderItems", { ...item, orderId: id });
    return { id };
  },
});
