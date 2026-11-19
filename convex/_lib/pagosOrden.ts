import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

/**
 * pagos-mercadopago T3 → T4 seam: what an approved payment does to its order.
 * Called inside the mutation that moves a payment to `approved` (and for a new approved
 * row of a late approval), exactly once per approval; repeated notifications never reach it.
 */

/**
 * No-op until T4 (take-away and viandas online payment): T4 will release the order into
 * the kitchen queue here. It must stay idempotent and must not throw for a settled order.
 */
export async function onPagoAprobado(ctx: MutationCtx, payment: Doc<"payments">): Promise<void> {
  void ctx;
  void payment;
}

/**
 * Whether the order of a closed attempt still waits for its payment (T4 owns the
 * "waiting for payment" order state, S9). Until then no order waits, so a late approval is
 * always flagged for review (the conservative answer).
 */
export async function pedidoEsperaPago(ctx: MutationCtx, payment: Doc<"payments">): Promise<boolean> {
  void ctx;
  void payment;
  return false;
}
