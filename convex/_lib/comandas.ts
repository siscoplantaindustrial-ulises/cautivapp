import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";

/**
 * comandas-mozo S4 S6: the items of a table session, in send order. Every send is its own
 * order (L2), so the table's "pedido" is the whole session. An item of a cancelled order
 * reads as voided.
 */
export async function itemsDeSesion(db: DatabaseReader, sessionId: Id<"tableSessions">) {
  const orders = await db
    .query("orders")
    .withIndex("by_session", (q) => q.eq("sessionId", sessionId))
    .collect();
  orders.sort((a, b) => a._creationTime - b._creationTime);
  const filas: { order: Doc<"orders">; item: Doc<"orderItems">; anulado: boolean }[] = [];
  for (const order of orders) {
    const items = await db
      .query("orderItems")
      .withIndex("by_order", (q) => q.eq("orderId", order._id))
      .collect();
    for (const item of items) filas.push({ order, item, anulado: item.anulado || order.estado === "cancelado" });
  }
  return filas;
}

/** S6 RF2: live items ready to deliver in a session. */
export async function listosDeSesion(db: DatabaseReader, sessionId: Id<"tableSessions">) {
  return (await itemsDeSesion(db, sessionId)).filter((f) => !f.anulado && f.item.estadoPreparacion === "listo").length;
}
