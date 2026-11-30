import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader, MutationCtx } from "../_generated/server";
import { itemsDelPedido, subtotalConPromo } from "./pedidos";

/**
 * recibo-pdf (docs/features/recibo-pdf.md): immutable internal receipts, one per settled
 * payment and one per approved refund. A receipt is a snapshot taken when it is issued (S9);
 * it is never edited and never recomputed from the carta (S10). Issuing is idempotent and runs
 * in its own mutation, scheduled by whoever settles the payment, so a failure never undoes the
 * payment (S12); the reconciliation re-schedules whatever is missing.
 */

/** Payment states in which money was received (a refund keeps the payment as collected). */
const COBRADOS: readonly Doc<"payments">["estado"][] = ["approved", "partially_refunded", "refunded"];
export const ESTADOS_CON_RECIBO = COBRADOS;

export type Linea = Doc<"recibos">["lineas"][number];

/** Schedules the issue of the receipt of a settled payment. Cannot fail the caller's transaction in practice. */
export async function programarReciboPago(ctx: MutationCtx, paymentId: Id<"payments">): Promise<void> {
  await ctx.scheduler.runAfter(0, internal.recibos.emitirPago, { recordId: paymentId });
}

/** Schedules the issue of the receipt of an approved refund. */
export async function programarReciboDevolucion(ctx: MutationCtx, refundId: Id<"refunds">): Promise<void> {
  await ctx.scheduler.runAfter(0, internal.recibos.emitirDevolucion, { recordId: refundId });
}

/** S5: the next correlative number. Runs inside the issuing mutation, so Convex serializes it: no gaps, no duplicates. */
async function siguienteNumero(ctx: MutationCtx): Promise<number> {
  const fila = await ctx.db.query("recibosContador").first();
  if (fila === null) {
    await ctx.db.insert("recibosContador", { ultimo: 1 });
    return 1;
  }
  const numero = fila.ultimo + 1;
  await ctx.db.patch(fila._id, { ultimo: numero });
  return numero;
}

/** S9: the lines paid, copied from the order as it is right now (never later again). */
async function lineasDelPedido(ctx: { db: DatabaseReader }, o: Doc<"orders">): Promise<Linea[]> {
  if (o.vianda !== undefined) {
    const v = o.vianda;
    return [
      {
        nombre: v.plato,
        variantes: v.guarnicion === undefined ? [] : [v.guarnicion],
        cantidad: v.cantidad,
        precioUnitario: v.precioUnitario,
        total: v.precioUnitario * v.cantidad,
      },
    ];
  }
  const items = await itemsDelPedido(ctx, o._id);
  // A late issue on an order cancelled by a total refund still lists what was paid.
  const pagados = items.filter((i) => !i.anulado);
  const usados = pagados.length === 0 && o.estado === "cancelado" ? items : pagados;
  return usados.map((i) => ({
    nombre: i.nombre,
    variantes: i.variantes.map((x) => `${x.grupo}: ${x.opcion}`),
    cantidad: i.cantidad,
    precioUnitario: i.precioUnitario,
    total: subtotalConPromo(i),
  }));
}

/**
 * Issues (once) the receipt of a settled payment of a take-away or vianda order. Returns it, or
 * null when nothing is issued: the payment is not settled (created, pending, processing,
 * rejected, expired, cancelled; S6) or its order is not take-away/vianda (mesa waits for its feature).
 */
export async function emitirReciboPago(ctx: MutationCtx, paymentId: Id<"payments">): Promise<Doc<"recibos"> | null> {
  const pago = await ctx.db.get(paymentId);
  if (pago === null || !COBRADOS.includes(pago.estado)) return null;
  const existente = await ctx.db.query("recibos").withIndex("by_payment", (q) => q.eq("paymentId", paymentId)).collect();
  const previo = existente.find((r) => r.tipo === "pago");
  if (previo !== undefined) {
    if (pago.reciboId === undefined) await ctx.db.patch(paymentId, { reciboId: previo._id });
    return previo;
  }
  const o = await ctx.db.get(pago.orderId);
  if (o === null || (o.canal !== "takeaway" && o.canal !== "vianda")) return null;
  const numero = await siguienteNumero(ctx);
  const online = pago.medio === "mercadopago";
  const id = await ctx.db.insert("recibos", {
    numero,
    tipo: "pago",
    paymentId,
    orderId: o._id,
    ...(o.vianda !== undefined ? { customerId: o.vianda.customerId } : {}),
    emitidoEn: Date.now(),
    canal: o.vianda !== undefined ? "viandas" : "takeaway",
    operacion: (online ? (pago.mpTransaccionId ?? pago.mpPaymentId ?? pago.mpOrderId) : undefined) ?? String(numero),
    medio: pago.medio,
    // The receipt of a payment states it as it was approved, even when issued after a refund.
    estadoPago: "approved",
    lineas: await lineasDelPedido(ctx, o),
    total: pago.monto,
  });
  await ctx.db.patch(paymentId, { reciboId: id });
  return (await ctx.db.get(id))!;
}

/**
 * S10: issues (once) the receipt of an approved refund. It references the receipt of the payment
 * (issued first if it was still missing) and copies its lines; the original is never touched.
 */
export async function emitirReciboDevolucion(ctx: MutationCtx, refundId: Id<"refunds">): Promise<Doc<"recibos"> | null> {
  const r = await ctx.db.get(refundId);
  if (r === null || r.estado !== "approved") return null;
  const previo = await ctx.db.query("recibos").withIndex("by_refund", (q) => q.eq("refundId", refundId)).first();
  if (previo !== null) {
    if (r.reciboId === undefined) await ctx.db.patch(refundId, { reciboId: previo._id });
    return previo;
  }
  const original = await emitirReciboPago(ctx, r.paymentId);
  const pago = await ctx.db.get(r.paymentId);
  if (original === null || pago === null) return null;
  const numero = await siguienteNumero(ctx);
  const id = await ctx.db.insert("recibos", {
    numero,
    tipo: "devolucion",
    paymentId: r.paymentId,
    refundId,
    reciboOriginalId: original._id,
    orderId: original.orderId,
    ...(original.customerId !== undefined ? { customerId: original.customerId } : {}),
    emitidoEn: Date.now(),
    canal: original.canal,
    operacion: r.mpRefundId ?? String(numero),
    medio: original.medio,
    estadoPago: pago.estado,
    lineas: original.lineas,
    total: original.total,
    montoDevuelto: r.monto,
  });
  await ctx.db.patch(refundId, { reciboId: id });
  return (await ctx.db.get(id))!;
}

/** What readers get: no internal ids of payments or refunds. */
export function vistaRecibo(r: Doc<"recibos">, numeroOriginal: number | null = null) {
  return {
    _id: r._id,
    numero: r.numero,
    tipo: r.tipo,
    numeroOriginal,
    emitidoEn: r.emitidoEn,
    canal: r.canal,
    operacion: r.operacion,
    medio: r.medio,
    estadoPago: r.estadoPago,
    lineas: r.lineas,
    total: r.total,
    montoDevuelto: r.montoDevuelto ?? null,
  };
}

/** The receipts of a set of rows as views, resolving the number of the receipt a refund refers to. */
export async function vistasRecibos(ctx: { db: DatabaseReader }, filas: Doc<"recibos">[]) {
  const ordenadas = [...filas].sort((a, b) => a.numero - b.numero);
  const out = [];
  for (const r of ordenadas) {
    const original = r.reciboOriginalId === undefined ? null : await ctx.db.get(r.reciboOriginalId);
    out.push(vistaRecibo(r, original?.numero ?? null));
  }
  return out;
}

/** S12: settled payments / approved refunds from the last days that still lack a receipt (bounded). */
export const RECIBOS_VENTANA_MS = 7 * 24 * 60 * 60_000;
export const RECIBOS_LOTE = 50;

/** Only take-away and vianda orders get receipts today; others would be retried forever for nothing. */
async function pedidoConRecibo(ctx: MutationCtx, orderId: Id<"orders">): Promise<boolean> {
  const o = await ctx.db.get(orderId);
  return o !== null && (o.canal === "takeaway" || o.canal === "vianda");
}

export async function reintentarRecibos(ctx: MutationCtx, now: number): Promise<number> {
  const desde = now - RECIBOS_VENTANA_MS;
  let n = 0;
  for (const estado of COBRADOS) {
    const pagos = await ctx.db
      .query("payments")
      .withIndex("by_estado_recibo", (q) => q.eq("estado", estado).eq("reciboId", undefined).gt("actualizadoEn", desde))
      .take(RECIBOS_LOTE);
    for (const p of pagos) {
      if (!(await pedidoConRecibo(ctx, p.orderId))) continue;
      await programarReciboPago(ctx, p._id);
      n++;
    }
  }
  const devs = await ctx.db
    .query("refunds")
    .withIndex("by_estado_recibo", (q) => q.eq("estado", "approved").eq("reciboId", undefined).gt("actualizadoEn", desde))
    .take(RECIBOS_LOTE);
  for (const d of devs) {
    const pago = await ctx.db.get(d.paymentId);
    if (pago === null || !(await pedidoConRecibo(ctx, pago.orderId))) continue;
    await programarReciboDevolucion(ctx, d._id);
    n++;
  }
  return n;
}

