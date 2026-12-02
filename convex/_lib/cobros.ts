import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";
import { cuentaConPedidos } from "./cuenta";
import { tienePagosDeSesion } from "./pagosSesion";

/**
 * pedidos-core L3 → pagos-mercadopago S6: money received for an order, read from the real
 * `payments` / `refunds` tables. This is the ONLY place the order features ask about payments.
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

/** S12: states in which the money was received (a refund keeps the payment as collected). */
const COBRADOS: readonly Doc<"payments">["estado"][] = ["approved", "partially_refunded", "refunded"];

async function pagosCobrados(ctx: Ctx, orderId: Id<"orders">): Promise<Doc<"payments">[]> {
  const todos = await ctx.db.query("payments").withIndex("by_order", (q) => q.eq("orderId", orderId)).collect();
  // pago-en-mesa (ADR-010): session payments are anchored to an order but are not ITS payments.
  return todos.filter((p) => p.sessionId === undefined && COBRADOS.includes(p.estado));
}

/** Online attempts not settled yet: the money is on its way (pagos-mercadopago `pending`/`processing`). */
const EN_PROCESO: readonly Doc<"payments">["estado"][] = ["pending", "processing"];

/** cuenta-en-vivo S7: amount of the order's payments still in process (not yet received, not failed). */
export async function enProcesoDelPedido(ctx: Ctx, orderId: Id<"orders">): Promise<number> {
  const todos = await ctx.db.query("payments").withIndex("by_order", (q) => q.eq("orderId", orderId)).collect();
  return todos.filter((p) => p.sessionId === undefined && EN_PROCESO.includes(p.estado)).reduce((a, p) => a + p.monto, 0);
}

/**
 * S6 L2: "cobrado" is derived from `payments`. Orders delivered before manual payments
 * existed only carry `cobradoEn` (stored data is not migrated), so that still reads as cobrado.
 */
export async function pedidoCobradoDirecto(ctx: Ctx, order: Doc<"orders">): Promise<boolean> {
  const legado = (order.takeAway ?? order.vianda)?.cobradoEn !== undefined;
  return legado || (await pagosCobrados(ctx, order._id)).length > 0;
}

/**
 * pedidoCobradoDirecto, or (pago-en-mesa, ADR-010) a mesa order the session payments cover in
 * full: that coverage is derived from the session bill, so take-away and viandas, which have no
 * session payments, behave exactly as before.
 */
export async function pedidoCobrado(ctx: Ctx, order: Doc<"orders">): Promise<boolean> {
  if (await pedidoCobradoDirecto(ctx, order)) return true;
  if (order.sessionId === undefined || !(await tienePagosDeSesion(ctx.db, order.sessionId))) return false;
  return (await cuentaConPedidos(ctx.db, order.sessionId)).pagados.has(order._id);
}

/**
 * R7: `cobrado` = sum of the payments received; `devuelto` = refunds of those payments that
 * were not rejected (pending ones reserve their amount, as `assertDevolucion` counts them).
 * A legacy order (`cobradoEn` only) has no amount on record, so it reports 0.
 */
export async function cobrosDelPedido(ctx: Ctx, orderId: Id<"orders">): Promise<{ cobrado: number; devuelto: number }> {
  if (override.cobrosDelPedido) return override.cobrosDelPedido(ctx, orderId);
  let cobrado = 0;
  let devuelto = 0;
  for (const p of await pagosCobrados(ctx, orderId)) {
    cobrado += p.monto;
    const refunds = await ctx.db.query("refunds").withIndex("by_payment", (q) => q.eq("paymentId", p._id)).collect();
    for (const r of refunds) if (r.estado !== "rejected") devuelto += r.monto;
  }
  return { cobrado, devuelto };
}

/**
 * R6: whether money was collected for this item. Payments are per order, not per item, so an
 * item counts as collected when its order has any payment received (or a legacy `cobradoEn`).
 */
export async function itemCobrado(ctx: Ctx, itemId: Id<"orderItems">): Promise<boolean> {
  if (override.itemCobrado) return override.itemCobrado(ctx, itemId);
  const item = await ctx.db.get(itemId);
  if (item === null) return false;
  const order = await ctx.db.get(item.orderId);
  return order !== null && (await pedidoCobrado(ctx, order));
}
