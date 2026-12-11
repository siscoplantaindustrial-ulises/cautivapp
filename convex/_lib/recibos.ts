import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader, MutationCtx } from "../_generated/server";
import { itemsDelPedido, subtotalConPromo } from "./pedidos";
import { cuentaConPedidos } from "./cuenta";
import { pagosDeSesion } from "./pagosSesion";
import { datosReciboMesa, lineasDeTodo } from "./recibosMesa";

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
 * Issues (once) the receipt of a settled payment of a take-away, vianda or table payment. Returns it,
 * or null when nothing is issued: the payment is not settled (created, pending, processing,
 * rejected, expired, cancelled; S6) or its order is of no channel with receipts.
 * recibo-mesa: a table payment (`sessionId`) states the table number, its tip and what it covered.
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
  if (o === null) return null;
  const mesa = await datosReciboMesa(ctx.db, pago);
  if (mesa === null && (pago.sessionId !== undefined || (o.canal !== "takeaway" && o.canal !== "vianda"))) return null;
  const numero = await siguienteNumero(ctx);
  const online = pago.medio === "mercadopago";
  const id = await ctx.db.insert("recibos", {
    numero,
    tipo: "pago",
    paymentId,
    orderId: o._id,
    ...(o.vianda !== undefined ? { customerId: o.vianda.customerId } : {}),
    emitidoEn: Date.now(),
    canal: mesa !== null ? "mesa" : o.vianda !== undefined ? "viandas" : "takeaway",
    ...(mesa !== null ? { mesa: mesa.mesa } : {}),
    operacion: (online ? (pago.mpTransaccionId ?? pago.mpPaymentId ?? pago.mpOrderId) : undefined) ?? String(numero),
    medio: pago.medio,
    // The receipt of a payment states it as it was approved, even when issued after a refund.
    estadoPago: "approved",
    lineas: mesa !== null ? mesa.lineas : await lineasDelPedido(ctx, o),
    // A table payment charged its tip apart from the sale: the total is what was charged.
    total: pago.monto + (mesa?.propina ?? 0),
    ...(mesa?.propina !== undefined ? { propina: mesa.propina } : {}),
    ...(mesa?.descuento !== undefined ? { descuento: mesa.descuento } : {}),
    ...(mesa?.promo !== undefined ? { promo: mesa.promo } : {}),
    ...(mesa?.pagadoAntes !== undefined ? { pagadoAntes: mesa.pagadoAntes } : {}),
  });
  await ctx.db.patch(paymentId, { reciboId: id });
  return (await ctx.db.get(id))!;
}

/**
 * recibo-mesa S5: issues (once per session, ever) the full-bill receipt when the saldo of the table is zero, whichever way it
 * got there (it runs after every settled table payment, so Mercado Pago, waiter and manual all reach it). Snapshot of every
 * consumption at its price (R5), promo/descuento, and what was paid per medio (amounts only, cuenta-en-vivo R3). It stays
 * immutable: a later refund that reopens the balance is covered by the refund receipts (R6), and paying it again issues no
 * second full-bill receipt. `orderId` anchors it (the receipt has no payment of its own). Returns it, or null while there is a saldo.
 */
export async function emitirReciboCuenta(ctx: MutationCtx, sessionId: Id<"tableSessions">, orderId: Id<"orders">): Promise<Doc<"recibos"> | null> {
  const previo = await ctx.db.query("recibos").withIndex("by_session", (q) => q.eq("sessionId", sessionId)).first();
  if (previo !== null) return previo;
  const sesion = await ctx.db.get(sessionId);
  const mesa = sesion === null ? null : await ctx.db.get(sesion.tableId);
  if (mesa === null) return null;
  const { cuenta } = await cuentaConPedidos(ctx.db, sessionId);
  // `saldo` also subtracts money still in process: only what was received counts here.
  if (cuenta.pagado <= 0 || cuenta.saldo + cuenta.enProceso > 0) return null;
  const porMedio = new Map<Doc<"payments">["medio"], number>();
  let propina = 0;
  for (const p of await pagosDeSesion(ctx.db, sessionId)) {
    if (!COBRADOS.includes(p.estado)) continue;
    let neto = p.monto + (p.propina ?? 0);
    for (const r of await ctx.db.query("refunds").withIndex("by_payment", (q) => q.eq("paymentId", p._id)).collect()) if (r.estado !== "rejected") neto -= r.monto;
    propina += p.propina ?? 0;
    porMedio.set(p.medio, (porMedio.get(p.medio) ?? 0) + neto);
  }
  const pagos = [...porMedio].filter(([, monto]) => monto !== 0).map(([medio, monto]) => ({ medio, monto }));
  const { lineas, promo, descuento } = await lineasDeTodo(ctx.db, sessionId);
  const numero = await siguienteNumero(ctx);
  const id = await ctx.db.insert("recibos", {
    numero,
    tipo: "cuenta",
    sessionId,
    orderId,
    emitidoEn: Date.now(),
    canal: "mesa",
    mesa: mesa.numero,
    operacion: String(numero),
    estadoPago: "approved",
    pagos,
    lineas,
    total: pagos.reduce((a, p) => a + p.monto, 0),
    ...(propina > 0 ? { propina } : {}),
    ...(descuento > 0 ? { descuento } : {}),
    ...(promo > 0 ? { promo } : {}),
  });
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
    ...(original.mesa !== undefined ? { mesa: original.mesa } : {}),
    operacion: r.mpRefundId ?? String(numero),
    medio: original.medio,
    estadoPago: pago.estado,
    lineas: original.lineas,
    total: original.total,
    ...(original.propina !== undefined ? { propina: original.propina } : {}),
    ...(original.descuento !== undefined ? { descuento: original.descuento } : {}),
    ...(original.promo !== undefined ? { promo: original.promo } : {}),
    ...(original.pagadoAntes !== undefined ? { pagadoAntes: original.pagadoAntes } : {}),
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
    mesa: r.mesa ?? null,
    operacion: r.operacion,
    medio: r.medio ?? null,
    pagos: r.pagos ?? null,
    estadoPago: r.estadoPago,
    lineas: r.lineas,
    total: r.total,
    propina: r.propina ?? null,
    descuento: r.descuento ?? null,
    promo: r.promo ?? null,
    pagadoAntes: r.pagadoAntes ?? null,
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

/** Take-away, vianda and table payments get receipts; others would be retried forever for nothing. */
async function pagoConRecibo(ctx: MutationCtx, pago: Doc<"payments">): Promise<boolean> {
  if (pago.sessionId !== undefined) return true;
  const o = await ctx.db.get(pago.orderId);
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
      if (!(await pagoConRecibo(ctx, p))) continue;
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
    if (pago === null || !(await pagoConRecibo(ctx, pago))) continue;
    await programarReciboDevolucion(ctx, d._id);
    n++;
  }
  return n;
}

