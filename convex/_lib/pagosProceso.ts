import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { audit } from "./audit";
import { encolarAviso } from "./avisos";
import type { MpOrden } from "./mpApi";
import { camino, type CodigoRevision, estadoDesdeMp } from "./pagos";
import { programarReciboPago } from "./recibos";
import { liberarReservaDePago } from "./pagosMesa";
import { aprobarPagoSesion } from "./pagosMesaPago";
import { liberarPedidoVencido, onPagoAprobado, pedidoEsperaPago } from "./pagosOrden";

/** L23 d: the Orders event (`type=order`; one doc page says `orders_v2`). Anything else is ignored. */
export const TIPOS_ORDEN: readonly string[] = ["order", "orders_v2"];

/**
 * pagos-mercadopago S4 / L8 / L23: applies one order, as the Mercado Pago Orders API reports it,
 * to our `payments`. Runs inside a single mutation, so an order id notified twice (or two
 * events racing) moves the state once (R3). It never trusts the notification: `pago` comes
 * from `consultarOrden` (R1). R5: a payment that does not match its attempt is flagged for
 * review and never approved.
 */

/** The only thing the processor reports back to the event ledger. */
export type Resultado = { error?: string };

const CERRADOS: readonly Doc<"payments">["estado"][] = ["rejected", "expired", "cancelled"];
const COBRADOS: readonly Doc<"payments">["estado"][] = ["approved", "partially_refunded", "refunded"];

/** Active members with the system role `dueno`. */
async function duenos(ctx: MutationCtx): Promise<Id<"users">[]> {
  const role = await ctx.db.query("roles").withIndex("by_clave", (q) => q.eq("clave", "dueno")).unique();
  if (role === null) return [];
  const members = await ctx.db.query("memberships").withIndex("by_role", (q) => q.eq("roleId", role._id)).collect();
  return members.flatMap((m) => (m.estado === "activa" && m.userId !== undefined ? [m.userId] : []));
}

/** Avisos R5: the text never carries amounts, names or references. */
const avisarDuenos = async (ctx: MutationCtx, clave: string) =>
  encolarAviso(
    ctx,
    { clave, titulo: "Pago en revisión", cuerpo: "Un pago de Mercado Pago necesita tu revisión." },
    await duenos(ctx),
  );

/**
 * D3: flags the payment (state untouched), audits it (no user: the system did it) and
 * tells the owner. The motivo names the Mercado Pago payment, so each distinct payment is
 * audited and notified once (no lost cobro), while repeated notifications of the same one
 * neither re-audit nor re-notify.
 */
async function marcarRevision(
  ctx: MutationCtx,
  payment: Doc<"payments">,
  causa: string,
  codigo: CodigoRevision,
  clave: string,
  mpId: string,
) {
  const motivo = `${causa} (pago de Mercado Pago ${mpId})`;
  if (payment.revision?.motivo === motivo) return;
  const en = Date.now();
  await ctx.db.patch(payment._id, { revision: { motivo, en, codigo }, actualizadoEn: en });
  await audit(ctx, {
    accion: "payments.revision",
    entidad: "payments",
    id: payment._id,
    antes: { estado: payment.estado, revision: payment.revision ?? null },
    despues: { estado: payment.estado, revision: { motivo, en, codigo } },
    motivo,
  });
  await avisarDuenos(ctx, `pago.revision:${mpId}:${clave}`);
}

const refrescar = async (ctx: MutationCtx, id: Id<"payments">) => (await ctx.db.get(id))!;

export async function aplicarPago(ctx: MutationCtx, pago: MpOrden): Promise<Resultado> {
  // The row of this very MP order wins (R3), then the attempt that created it, then its reference.
  let intento = await ctx.db.query("payments").withIndex("by_mp_payment", (q) => q.eq("mpPaymentId", pago.id)).first();
  if (intento === null) intento = await ctx.db.query("payments").withIndex("by_mp_order", (q) => q.eq("mpOrderId", pago.id)).first();
  if (intento === null && pago.externalReference !== null) {
    const ref = pago.externalReference;
    intento = await ctx.db.query("payments").withIndex("by_external_reference", (q) => q.eq("externalReference", ref)).first();
  }
  if (intento === null) {
    // Nothing to attach it to: no row is invented, a human decides.
    await avisarDuenos(ctx, `pago.referencia:${pago.id}`);
    return { error: "Referencia desconocida: el pago no corresponde a ningún intento." };
  }

  // R5: amount, currency and positivity, before any state change.
  if (pago.monto <= 0) return revisar(ctx, intento, "monto inválido informado por Mercado Pago", "monto_invalido", "monto", pago.id);
  if (pago.moneda !== "ARS") return revisar(ctx, intento, "la moneda del pago no es ARS", "moneda", "moneda", pago.id);
  // pago-en-mesa: Mercado Pago charges monto + propina of a table payment (the tip is kept apart).
  if (pago.monto !== intento.monto + (intento.propina ?? 0)) return revisar(ctx, intento, "el monto no coincide con el del intento", "monto_distinto", "monto", pago.id);

  const mismo = intento.mpPaymentId === pago.id;

  // L23 b: a refund made through the app (or a settled-as-refunded row) is already in our books;
  // a `refunded` order with none of ours was refunded outside the app: a human decides.
  if (pago.status === "refunded" && (mismo || intento.mpOrderId === pago.id)) {
    if (intento.estado === "refunded" || (await tieneDevolucion(ctx, intento._id))) return {};
    return revisar(ctx, intento, `estado "${pago.status}" de Mercado Pago sin una devolución de la app`, "devolucion_externa", `estado:${pago.status}`, pago.id);
  }
  const objetivo = estadoDesdeMp(pago.status, pago.statusDetail, intento.estado);

  // R3: this payment is already settled in our books; MP repeating "approved" changes nothing.
  if (objetivo === "approved" && mismo && COBRADOS.includes(intento.estado)) return {};

  // D2: an approval that cannot move this attempt becomes its own approved row.
  // An attempt bound to this very order (an earlier non-approved read) that closed meanwhile counts too;
  // its approved row, once made, is what makes a replay a no-op (R3).
  if (objetivo === "approved" && mismo && CERRADOS.includes(intento.estado)) {
    const filas = await ctx.db.query("payments").withIndex("by_mp_payment", (q) => q.eq("mpPaymentId", pago.id)).collect();
    if (filas.some((f) => COBRADOS.includes(f.estado))) return {};
    return aprobadoAparte(ctx, intento, pago);
  }
  if (objetivo === "approved" && !mismo && (CERRADOS.includes(intento.estado) || COBRADOS.includes(intento.estado) || intento.mpPaymentId !== undefined)) {
    return aprobadoAparte(ctx, intento, pago);
  }
  // Another MP payment of the same attempt that is not an approval never changes it.
  if (!mismo && intento.mpPaymentId !== undefined) return {};

  // S4 (panel-mobile-y-pagos): a cancellation of an attempt that already expired moves no money and
  // leaves nothing to decide; it is ignored (no state change, no review, no aviso).
  if (pago.status === "canceled" && intento.estado === "expired") return {};

  if (objetivo === null) {
    return revisar(ctx, intento, `estado "${pago.status}" de Mercado Pago sin correspondencia`, "estado_desconocido", `estado:${pago.status}`, pago.id);
  }
  const pasos = camino(intento.estado, objetivo);
  if (pasos === null) {
    return revisar(ctx, intento, `el estado "${pago.status}" de Mercado Pago no es válido para un pago ${intento.estado}`, "estado_invalido", `estado:${pago.status}`, pago.id);
  }
  const ahora = Date.now();
  if (pasos.length === 0) {
    if (intento.mpPaymentId === undefined) await ctx.db.patch(intento._id, { mpPaymentId: pago.id, actualizadoEn: ahora });
    return {};
  }
  // The state machine is walked step by step; the row only keeps the last one.
  await ctx.db.patch(intento._id, {
    estado: pasos[pasos.length - 1],
    mpPaymentId: pago.id,
    ...(objetivo === "approved" && pago.transaccionId !== null ? { mpTransaccionId: pago.transaccionId } : {}),
    actualizadoEn: ahora,
  });
  // S9: Mercado Pago reports the checkout lapsed: the order is released like any other expiry.
  if (objetivo === "expired") await liberarPedidoVencido(ctx, await refrescar(ctx, intento._id));
  // pago-en-mesa S5 S6: Mercado Pago said the payment failed for good: its balance hold is freed.
  else if (intento.sessionId !== undefined && CERRADOS.includes(objetivo)) await liberarReservaDePago(ctx, intento);
  if (objetivo === "approved") {
    const fila = await refrescar(ctx, intento._id);
    // recibo-pdf S6 S12: the receipt is issued apart (scheduled), so it can never undo the approval.
    // recibo-mesa: a table payment gets its receipt too, and has its own approval (hold, saldo).
    await programarReciboPago(ctx, intento._id);
    const pedido = fila.sessionId !== undefined ? await aprobarPagoSesion(ctx, fila) : await onPagoAprobado(ctx, fila);
    if (pedido !== null) await marcarRevision(ctx, await refrescar(ctx, intento._id), pedido.motivo, pedido.codigo, "pedido", pago.id);
  }
  return {};
}

/** A refund of ours that is not rejected (pending ones count: the order may already be refunded). */
async function tieneDevolucion(ctx: MutationCtx, paymentId: Id<"payments">): Promise<boolean> {
  const rs = await ctx.db.query("refunds").withIndex("by_payment", (q) => q.eq("paymentId", paymentId)).collect();
  return rs.some((r) => r.estado !== "rejected");
}

async function revisar(
  ctx: MutationCtx,
  payment: Doc<"payments">,
  motivo: string,
  codigo: CodigoRevision,
  clave: string,
  mpId: string,
): Promise<Resultado> {
  await marcarRevision(ctx, payment, motivo, codigo, clave, mpId);
  return {};
}

/**
 * L4 D2: a verified approval on an attempt that is closed (rejected, expired, cancelled),
 * already approved by another MP payment, or tied to another MP payment. The attempt is
 * left alone; a new `approved` row (same order, API amount) records the money received.
 * It is flagged unless the order still waits for its payment on a closed attempt.
 */
async function aprobadoAparte(ctx: MutationCtx, intento: Doc<"payments">, pago: MpOrden): Promise<Resultado> {
  if (intento.sessionId !== undefined) return aprobadoAparteSesion(ctx, intento, pago);
  const ahora = Date.now();
  const id = await ctx.db.insert("payments", {
    orderId: intento.orderId,
    monto: pago.monto,
    moneda: "ARS",
    medio: "mercadopago",
    estado: "approved",
    idempotencyKey: `mp:${pago.id}`,
    mpPaymentId: pago.id,
    mpOrderId: pago.id,
    ...(pago.transaccionId !== null ? { mpTransaccionId: pago.transaccionId } : {}),
    creadoEn: ahora,
    actualizadoEn: ahora,
  });
  await programarReciboPago(ctx, id);
  const nueva = await refrescar(ctx, id);
  const cerrado = CERRADOS.includes(intento.estado);
  if (!(cerrado && (await pedidoEsperaPago(ctx, intento)))) {
    const [motivo, codigo]: [string, CodigoRevision] = COBRADOS.includes(intento.estado)
      ? ["pago duplicado", "pago_duplicado"]
      : cerrado
        ? ["aprobado sobre un intento cerrado", "intento_cerrado"]
        : ["aprobado sobre un intento con otro pago", "intento_con_otro_pago"];
    await marcarRevision(ctx, nueva, motivo, codigo, "aparte", pago.id);
  }
  // The order is released if it still waits; otherwise its motivo flags the row (once).
  const pedido = await onPagoAprobado(ctx, await refrescar(ctx, id));
  const fila = await refrescar(ctx, id);
  if (pedido !== null && fila.revision === undefined) await marcarRevision(ctx, fila, pedido.motivo, pedido.codigo, "pedido", pago.id);
  return {};
}

/**
 * pago-en-mesa S7 R6: a verified approval on a table payment that cannot move (closed, already
 * approved, tied to another MP payment). A new `approved` session row records the money (the
 * tip kept apart, same anchor and hold). It is accepted if the saldo still covers it; if the table
 * ends over-paid it is flagged for the owner (`aprobarPagoSesion`). Its receipt is issued apart; no order logic.
 */
async function aprobadoAparteSesion(ctx: MutationCtx, intento: Doc<"payments">, pago: MpOrden): Promise<Resultado> {
  const ahora = Date.now();
  const id = await ctx.db.insert("payments", {
    orderId: intento.orderId,
    sessionId: intento.sessionId,
    balanceHoldId: intento.balanceHoldId,
    ...(intento.accesoId !== undefined ? { accesoId: intento.accesoId } : {}),
    monto: intento.monto,
    ...(intento.propina !== undefined ? { propina: intento.propina } : {}),
    moneda: "ARS",
    medio: "mercadopago",
    estado: "approved",
    idempotencyKey: `mp:${pago.id}`,
    mpPaymentId: pago.id,
    mpOrderId: pago.id,
    ...(pago.transaccionId !== null ? { mpTransaccionId: pago.transaccionId } : {}),
    creadoEn: ahora,
    actualizadoEn: ahora,
  });
  await programarReciboPago(ctx, id);
  const revision = await aprobarPagoSesion(ctx, await refrescar(ctx, id));
  if (revision !== null) await marcarRevision(ctx, await refrescar(ctx, id), revision.motivo, revision.codigo, "aparte", pago.id);
  return {};
}
