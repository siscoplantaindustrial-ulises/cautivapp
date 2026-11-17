import type { Id } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";

/**
 * R4 / L3: "does this product have sales?". `orderItems` does not exist yet
 * (pedidos-core), so this answers false. pedidos-core replaces the body with a lookup
 * of `orderItems` by product. This is the ONLY place carta-admin asks the question.
 */
type Hook = (ctx: { db: DatabaseReader }, productId: Id<"products">) => Promise<boolean>;

let override: Hook | null = null;

/** Test-only: stands in for pedidos-core. Pass `null` to restore the default. */
export function setVentasOverrideForTest(hook: Hook | null): void {
  override = hook;
}

export async function productoTieneVentas(
  ctx: { db: DatabaseReader },
  productId: Id<"products">,
): Promise<boolean> {
  if (override !== null) return override(ctx, productId);
  return false;
}
