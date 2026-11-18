import type { Id } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";

/**
 * pedidos-core L3: money received for an order. Payments do not exist yet
 * (pagos-mercadopago, pago-en-mesa), so nothing is charged or refunded. Those features
 * replace these bodies; this is the ONLY place pedidos-core asks about payments.
 */
type Ctx = { db: DatabaseReader };
export type CobrosHooks = {
  cobrosDelPedido?: (ctx: Ctx, orderId: Id<"orders">) => Promise<{ cobrado: number; devuelto: number }>;
  itemCobrado?: (ctx: Ctx, itemId: Id<"orderItems">) => Promise<boolean>;
};

let override: CobrosHooks = {};

/** Test-only: stands in for the payments features. Pass `{}` to restore the defaults. */
export function setCobrosOverrideForTest(hooks: CobrosHooks): void {
  override = hooks;
}

export async function cobrosDelPedido(ctx: Ctx, orderId: Id<"orders">): Promise<{ cobrado: number; devuelto: number }> {
  if (override.cobrosDelPedido) return override.cobrosDelPedido(ctx, orderId);
  return { cobrado: 0, devuelto: 0 };
}

/** R6: whether money was collected for this item (false until payments exist). */
export async function itemCobrado(ctx: Ctx, itemId: Id<"orderItems">): Promise<boolean> {
  if (override.itemCobrado) return override.itemCobrado(ctx, itemId);
  return false;
}
