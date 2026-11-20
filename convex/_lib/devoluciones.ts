import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader, MutationCtx } from "../_generated/server";
import { camino, assertTransicion, estadoTrasDevolucion } from "./pagos";

/**
 * pagos-mercadopago T6 (S7, R7): refund bookkeeping shared by the panel mutation and the
 * Mercado Pago outcome mutations. Amounts are integer cents.
 */

/** R7: refunds that count against `cobrado`: every one not rejected (pending ones reserve). */
export async function devueltoReservado(ctx: { db: DatabaseReader }, paymentId: Id<"payments">): Promise<number> {
  const refunds = await ctx.db.query("refunds").withIndex("by_payment", (q) => q.eq("paymentId", paymentId)).collect();
  return refunds.filter((r) => r.estado !== "rejected").reduce((a, r) => a + r.monto, 0);
}

/**
 * Moves the payment to the state its APPROVED refunds imply (money really returned):
 * `partially_refunded` or `refunded`, through the closed transitions (S12, D1). Re-reads
 * everything, so it is idempotent. Only `estado`/`actualizadoEn` change; never a delete.
 */
export async function sincronizarEstadoDelPago(ctx: MutationCtx, paymentId: Id<"payments">): Promise<Doc<"payments">["estado"] | null> {
  const pago = await ctx.db.get(paymentId);
  if (pago === null) return null;
  const refunds = await ctx.db.query("refunds").withIndex("by_payment", (q) => q.eq("paymentId", paymentId)).collect();
  const devuelto = refunds.filter((r) => r.estado === "approved").reduce((a, r) => a + r.monto, 0);
  if (devuelto <= 0) return pago.estado;
  const destino = estadoTrasDevolucion({ cobrado: pago.monto, devuelto });
  const pasos = camino(pago.estado, destino);
  if (pasos === null) return pago.estado; // e.g. a payment that is not collected: left as is
  let actual = pago.estado;
  for (const paso of pasos) {
    assertTransicion(actual, paso);
    actual = paso;
  }
  if (actual !== pago.estado) await ctx.db.patch(paymentId, { estado: actual, actualizadoEn: Date.now() });
  return actual;
}

export const nuevaClaveDevolucion = (): string => {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return `refund:${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
};
