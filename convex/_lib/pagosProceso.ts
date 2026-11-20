import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { audit } from "./audit";
import { encolarAviso } from "./avisos";
import type { MpPago } from "./mpApi";
import { camino, estadoDesdeMp } from "./pagos";
import { onPagoAprobado, pedidoEsperaPago } from "./pagosOrden";

/**
 * pagos-mercadopago S4 / L8: applies one payment, as the Mercado Pago API reports it, to
 * our `payments`. Runs inside a single mutation, so a payment id notified twice (or two
 * events racing) moves the state once (R3). It never trusts the notification: `pago` comes
 * from `consultarPago` (R1). R5: a payment that does not match its attempt is flagged for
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
async function marcarRevision(ctx: MutationCtx, payment: Doc<"payments">, causa: string, codigo: string, mpId: string) {
  const motivo = `${causa} (pago de Mercado Pago ${mpId})`;
  if (payment.revision?.motivo === motivo) return;
  const en = Date.now();
  await ctx.db.patch(payment._id, { revision: { motivo, en }, actualizadoEn: en });
  await audit(ctx, {
    accion: "payments.revision",
    entidad: "payments",
    id: payment._id,
    antes: { estado: payment.estado, revision: payment.revision ?? null },
    despues: { estado: payment.estado, revision: { motivo, en } },
    motivo,
  });
  await avisarDuenos(ctx, `pago.revision:${mpId}:${codigo}`);
}

const refrescar = async (ctx: MutationCtx, id: Id<"payments">) => (await ctx.db.get(id))!;

export async function aplicarPago(ctx: MutationCtx, pago: MpPago): Promise<Resultado> {
  // The row of this very MP payment wins (R3); otherwise the attempt it was paid on.
  let intento = await ctx.db.query("payments").withIndex("by_mp_payment", (q) => q.eq("mpPaymentId", pago.id)).first();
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
  if (pago.monto <= 0) return revisar(ctx, intento, "monto inválido informado por Mercado Pago", "monto", pago.id);
  if (pago.moneda !== "ARS") return revisar(ctx, intento, "la moneda del pago no es ARS", "moneda", pago.id);
  if (pago.monto !== intento.monto) return revisar(ctx, intento, "el monto no coincide con el del intento", "monto", pago.id);

  const objetivo = estadoDesdeMp(pago.status);
  const mismo = intento.mpPaymentId === pago.id;

  // R3: this payment is already settled in our books; MP repeating "approved" changes nothing.
  if (objetivo === "approved" && mismo && COBRADOS.includes(intento.estado)) return {};

  // D2: an approval that cannot move this attempt becomes its own approved row.
  if (objetivo === "approved" && !mismo && (CERRADOS.includes(intento.estado) || COBRADOS.includes(intento.estado) || intento.mpPaymentId !== undefined)) {
    return aprobadoAparte(ctx, intento, pago);
  }
  // Another MP payment of the same attempt that is not an approval never changes it.
  if (!mismo && intento.mpPaymentId !== undefined) return {};

  if (objetivo === null) {
    return revisar(ctx, intento, `estado "${pago.status}" de Mercado Pago sin correspondencia`, `estado:${pago.status}`, pago.id);
  }
  const pasos = camino(intento.estado, objetivo);
  if (pasos === null) {
    return revisar(ctx, intento, `el estado "${pago.status}" de Mercado Pago no es válido para un pago ${intento.estado}`, `estado:${pago.status}`, pago.id);
  }
  const ahora = Date.now();
  if (pasos.length === 0) {
    if (intento.mpPaymentId === undefined) await ctx.db.patch(intento._id, { mpPaymentId: pago.id, actualizadoEn: ahora });
    return {};
  }
  // The state machine is walked step by step; the row only keeps the last one.
  await ctx.db.patch(intento._id, { estado: pasos[pasos.length - 1], mpPaymentId: pago.id, actualizadoEn: ahora });
  if (objetivo === "approved") {
    const motivo = await onPagoAprobado(ctx, await refrescar(ctx, intento._id));
    if (motivo !== null) await marcarRevision(ctx, await refrescar(ctx, intento._id), motivo, "pedido", pago.id);
  }
  return {};
}

async function revisar(ctx: MutationCtx, payment: Doc<"payments">, motivo: string, codigo: string, mpId: string): Promise<Resultado> {
  await marcarRevision(ctx, payment, motivo, codigo, mpId);
  return {};
}

/**
 * L4 D2: a verified approval on an attempt that is closed (rejected, expired, cancelled),
 * already approved by another MP payment, or tied to another MP payment. The attempt is
 * left alone; a new `approved` row (same order, API amount) records the money received.
 * It is flagged unless the order still waits for its payment on a closed attempt.
 */
async function aprobadoAparte(ctx: MutationCtx, intento: Doc<"payments">, pago: MpPago): Promise<Resultado> {
  const ahora = Date.now();
  const id = await ctx.db.insert("payments", {
    orderId: intento.orderId,
    monto: pago.monto,
    moneda: "ARS",
    medio: "mercadopago",
    estado: "approved",
    idempotencyKey: `mp:${pago.id}`,
    mpPaymentId: pago.id,
    creadoEn: ahora,
    actualizadoEn: ahora,
  });
  const nueva = await refrescar(ctx, id);
  const cerrado = CERRADOS.includes(intento.estado);
  if (!(cerrado && (await pedidoEsperaPago(ctx, intento)))) {
    const motivo = COBRADOS.includes(intento.estado)
      ? "pago duplicado"
      : cerrado
        ? "aprobado sobre un intento cerrado"
        : "aprobado sobre un intento con otro pago";
    await marcarRevision(ctx, nueva, motivo, "aparte", pago.id);
  }
  // The order is released if it still waits; otherwise its motivo flags the row (once).
  const motivo = await onPagoAprobado(ctx, await refrescar(ctx, id));
  const fila = await refrescar(ctx, id);
  if (motivo !== null && fila.revision === undefined) await marcarRevision(ctx, fila, motivo, "pedido", pago.id);
  return {};
}
