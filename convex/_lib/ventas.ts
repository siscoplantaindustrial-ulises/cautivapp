import type { Id } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";

/**
 * R4 / L3 (carta-admin): "does this product have sales?". Answered by pedidos-core:
 * a product has sales when any order item references it, voided or not (the item
 * keeps pointing at it). This is the ONLY place carta-admin asks the question.
 */
type Hook = (ctx: { db: DatabaseReader }, productId: Id<"products">) => Promise<boolean>;

let override: Hook | null = null;

/** Test-only: forces the answer without creating orders. Pass `null` to restore it. */
export function setVentasOverrideForTest(hook: Hook | null): void {
  override = hook;
}

export async function productoTieneVentas(
  ctx: { db: DatabaseReader },
  productId: Id<"products">,
): Promise<boolean> {
  if (override !== null) return override(ctx, productId);
  const item = await ctx.db
    .query("orderItems")
    .withIndex("by_product", (q) => q.eq("productId", productId))
    .first();
  return item !== null;
}
