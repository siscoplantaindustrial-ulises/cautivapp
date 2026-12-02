import { v } from "convex/values";
import { accessError } from "./errors";

/**
 * pagos-mercadopago domain rules (docs/features/pagos-mercadopago.md, ADR-004).
 * Pure: no database, no network. Amounts are integer cents in ARS.
 */

export const PAYMENT_ESTADOS = [
  "created",
  "pending",
  "processing",
  "approved",
  "rejected",
  "expired",
  "cancelled",
  "partially_refunded",
  "refunded",
  "annulled",
] as const;
export type PaymentEstado = (typeof PAYMENT_ESTADOS)[number];

export const paymentEstadoValidator = v.union(
  v.literal("created"),
  v.literal("pending"),
  v.literal("processing"),
  v.literal("approved"),
  v.literal("rejected"),
  v.literal("expired"),
  v.literal("cancelled"),
  v.literal("partially_refunded"),
  v.literal("refunded"),
  v.literal("annulled"),
);

/**
 * Closed set of causes a payment can be flagged for review (one per `marcarRevision` cause).
 * Stored in `payments.revision.codigo`; optional there, so older rows (no code) stay valid.
 */
export const CODIGOS_REVISION = [
  "monto_invalido",
  "moneda",
  "monto_distinto",
  "devolucion_externa",
  "estado_desconocido",
  "estado_invalido",
  "pago_duplicado",
  "intento_cerrado",
  "intento_con_otro_pago",
  "pedido_cancelado",
  "pedido_al_retirar",
] as const;
export type CodigoRevision = (typeof CODIGOS_REVISION)[number];
export const codigoRevisionValidator = v.union(
  v.literal("monto_invalido"),
  v.literal("moneda"),
  v.literal("monto_distinto"),
  v.literal("devolucion_externa"),
  v.literal("estado_desconocido"),
  v.literal("estado_invalido"),
  v.literal("pago_duplicado"),
  v.literal("intento_cerrado"),
  v.literal("intento_con_otro_pago"),
  v.literal("pedido_cancelado"),
  v.literal("pedido_al_retirar"),
);

export const MEDIOS = ["mercadopago", "efectivo", "transferencia", "tarjeta"] as const;
export type MedioPago = (typeof MEDIOS)[number];
export const medioValidator = v.union(
  v.literal("mercadopago"),
  v.literal("efectivo"),
  v.literal("transferencia"),
  // pago-en-mesa S15 (L13): one "Tarjeta" option, credit and debit are not told apart. Only table payments use it.
  v.literal("tarjeta"),
);

/**
 * S12: the closed transitions. "Ninguna otra." `approved → refunded` is the total refund
 * of RF4 (Log D1). Rows created already settled (manual payments, a verified approval on a
 * closed attempt) start at their state; these rules govern every later change.
 */
const TRANSICIONES: Record<PaymentEstado, readonly PaymentEstado[]> = {
  created: ["pending"],
  pending: ["processing", "expired", "cancelled"],
  processing: ["approved", "rejected"],
  // pago-en-mesa T3 (S11): a manual table payment loaded by mistake is annulled (never deleted; refunds are for money that moved through us).
  approved: ["partially_refunded", "refunded", "annulled"],
  partially_refunded: ["refunded"],
  rejected: [],
  expired: [],
  cancelled: [],
  refunded: [],
  annulled: [],
};

export function puedeTransicionar(from: PaymentEstado, to: PaymentEstado): boolean {
  return TRANSICIONES[from].includes(to);
}

/**
 * The valid steps that lead from `from` to `to` (shortest), `[]` when already there,
 * or `null` when no valid path exists (R6: an approved payment never goes back).
 */
export function camino(from: PaymentEstado, to: PaymentEstado): PaymentEstado[] | null {
  if (from === to) return [];
  const previo = new Map<PaymentEstado, PaymentEstado>();
  const cola: PaymentEstado[] = [from];
  while (cola.length > 0) {
    const actual = cola.shift()!;
    for (const sig of TRANSICIONES[actual]) {
      if (sig === from || previo.has(sig)) continue;
      previo.set(sig, actual);
      if (sig === to) {
        const pasos: PaymentEstado[] = [];
        for (let e: PaymentEstado = to; e !== from; e = previo.get(e)!) pasos.unshift(e);
        return pasos;
      }
      cola.push(sig);
    }
  }
  return null;
}

/** Throws INVALID_TRANSITION unless `from → to` is one of S12's transitions. */
export function assertTransicion(from: PaymentEstado, to: PaymentEstado): void {
  if (!puedeTransicionar(from, to)) throw accessError("INVALID_TRANSITION");
}

/**
 * Mercado Pago Orders `status` (+ `status_detail`) onto our states (L23 b). `desde` is the
 * state of the row: a `canceled` order is `cancelled` from `pending` but `rejected` from
 * `processing` (no money moved); an order that lapsed by itself (`canceled/expired`, the checkout's
 * own 30 minutes) is `expired` from `pending`, so the order of the customer is released like any
 * expiry (S9; deviation from L23 b, which would strand it). `null`: a status that needs a human (`refunded` is resolved by
 * the caller first; `charged_back`, unknown or unexpected ones); the payment goes to review.
 */
export function estadoDesdeMp(status: string, statusDetail: string | null, desde: PaymentEstado): PaymentEstado | null {
  switch (status) {
    case "processed":
      return statusDetail === "accredited" || statusDetail === "partially_refunded" ? "approved" : null;
    case "created":
      return "pending";
    case "processing":
    case "action_required":
      return "processing";
    case "failed":
      return "rejected";
    case "canceled":
      if (desde === "processing") return "rejected";
      return desde === "pending" && statusDetail === "expired" ? "expired" : "cancelled";
    default:
      return null;
  }
}

export const PAGO_MSG = {
  monto: "El monto tiene que ser mayor a cero.",
  devolucionExcede: "La devolución supera lo cobrado.",
} as const;

/** S11: an amount is a positive integer number of cents. */
export function assertMonto(monto: number): void {
  if (!Number.isInteger(monto) || monto <= 0) throw accessError("INVALID_INPUT", PAGO_MSG.monto);
}

/**
 * R7: a refund of `monto` is allowed only while `devuelto + monto <= cobrado`.
 * `devuelto` counts every refund not rejected (pending ones reserve their amount).
 */
export function assertDevolucion(x: { cobrado: number; devuelto: number; monto: number }): void {
  if (!Number.isInteger(x.cobrado) || !Number.isInteger(x.devuelto)) throw accessError("INTERNAL");
  assertMonto(x.monto);
  if (x.devuelto + x.monto > x.cobrado) throw accessError("CONFLICT", PAGO_MSG.devolucionExcede);
}

/** The payment state once `devuelto` (> 0) of `cobrado` was refunded. */
export function estadoTrasDevolucion(x: { cobrado: number; devuelto: number }): PaymentEstado {
  return x.devuelto >= x.cobrado ? "refunded" : "partially_refunded";
}
