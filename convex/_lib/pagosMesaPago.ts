import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { cuentaDeSesion } from "./cuenta";
import { accessError } from "./errors";
import { assertMonto, type CodigoRevision } from "./pagos";
import { consumirReserva, type FormaPago, reservarPago, vincularPagoAReserva } from "./pagosMesa";
import { MENSAJES_PAGO_ONLINE, nuevaClave, pagoOnlineDisponible, VENCE_MS } from "./pagosOrden";

/**
 * pago-en-mesa T2 (ADR-010, S1 S5-S9): Mercado Pago for a table session. A table payment is a
 * `payments` row with `sessionId` (anchored to a mesa order) that consumes a balance hold. The
 * amount is always computed here (R1); Mercado Pago charges `monto + propina`, the tip stays apart.
 */

export const PAGOS_MESA_ONLINE_MSG = {
  clave: "La clave de pago no es válida.",
  tardio: "pago tardío con excedente en la mesa",
} as const;

/** Same shape as the other client keys (comandas, descuentos). */
export const CLAVE = /^[A-Za-z0-9_-]{16,64}$/;

export type InicioPago =
  | { ok: true; pagoId: Id<"payments">; monto: number; propina: number; total: number }
  | { ok: false; motivo: "saldo_cambio"; monto: number; mensaje: string };

const resultado = (p: Doc<"payments">): InicioPago => ({
  ok: true,
  pagoId: p._id,
  monto: p.monto,
  propina: p.propina ?? 0,
  total: p.monto + (p.propina ?? 0),
});

/** The anchor of a session payment: the latest order of the session that is not cancelled. */
export async function pedidoAncla(ctx: MutationCtx, sessionId: Id<"tableSessions">): Promise<Id<"orders">> {
  const ordenes = await ctx.db.query("orders").withIndex("by_session", (q) => q.eq("sessionId", sessionId)).collect();
  const ancla = [...ordenes].reverse().find((o) => o.estado !== "cancelado") ?? ordenes[ordenes.length - 1];
  if (ancla === undefined) throw accessError("CONFLICT", "La mesa no tiene saldo disponible para pagar.");
  return ancla._id;
}

/**
 * S1 S5: starts a Mercado Pago payment of the table. In ONE mutation: quote (R1), hold (R4), the
 * session payment linked to the hold, and the scheduled creation of the Mercado Pago order
 * (`pagosOnline:crearOrden`). Idempotent per client key and session: a retry returns the same
 * payment and takes no saldo twice. S13: a changed saldo reserves nothing and returns the new amount.
 */
export async function iniciarPagoMesa(
  ctx: MutationCtx,
  sesion: Doc<"tableSessions">,
  a: FormaPago & { clave: string; montoConfirmado?: number },
): Promise<InicioPago> {
  if (!CLAVE.test(a.clave)) throw accessError("INVALID_INPUT", PAGOS_MESA_ONLINE_MSG.clave);
  const idempotencyKey = `mesa:${sesion._id}:${a.clave}`;
  const previo = await ctx.db.query("payments").withIndex("by_idempotency_key", (q) => q.eq("idempotencyKey", idempotencyKey)).first();
  if (previo !== null) return resultado(previo);
  if (!pagoOnlineDisponible()) throw accessError("CONFLICT", MENSAJES_PAGO_ONLINE.noDisponible);

  const now = Date.now();
  const r = await reservarPago(ctx, {
    sessionId: sesion._id,
    forma: a.forma,
    monto: a.monto,
    propina: a.propina,
    montoConfirmado: a.montoConfirmado,
    venceEn: now + VENCE_MS,
  });
  if (!r.ok) return r;
  assertMonto(r.monto);
  const id = await ctx.db.insert("payments", {
    orderId: await pedidoAncla(ctx, sesion._id),
    sessionId: sesion._id,
    balanceHoldId: r.holdId,
    monto: r.monto,
    ...(r.propina > 0 ? { propina: r.propina } : {}),
    moneda: "ARS",
    medio: "mercadopago",
    estado: "created",
    idempotencyKey,
    externalReference: nuevaClave(),
    creadoEn: now,
    actualizadoEn: now,
  });
  await vincularPagoAReserva(ctx, r.holdId, id);
  await ctx.scheduler.runAfter(0, internal.pagosOnline.crearOrden, { recordId: id });
  return { ok: true, pagoId: id, monto: r.monto, propina: r.propina, total: r.monto + r.propina };
}

/**
 * Approval of a session payment (called once, right after its row became `approved`):
 * - its hold is still active → the hold is consumed (an equal part counts in the split);
 * - the hold is gone (released before the money arrived, R6) → accepted if the saldo covers it
 *   (a part of the split still counts); if it leaves the table over-paid it is returned as a
 *   revision `{motivo, codigo}` for the owner. Never touches take-away, vianda or receipts.
 */
export async function aprobarPagoSesion(
  ctx: MutationCtx,
  payment: Doc<"payments">,
): Promise<{ motivo: string; codigo: CodigoRevision } | null> {
  const sessionId = payment.sessionId;
  if (sessionId === undefined) return null;
  const hold = payment.balanceHoldId === undefined ? null : await ctx.db.get(payment.balanceHoldId);
  if (hold?.estado === "activa") {
    await consumirReserva(ctx, hold._id);
    return null;
  }
  if ((await cuentaDeSesion(ctx.db, sessionId)).saldo < 0) {
    // The closed set has no code of its own for this; `pago_duplicado` (money beyond what is owed) fits, the motivo says why.
    return { motivo: PAGOS_MESA_ONLINE_MSG.tardio, codigo: "pago_duplicado" };
  }
  // A part whose hold was released and is paid late still counts (capped: the parts never exceed the split).
  if (hold?.estado === "liberada" && hold.parte === true) {
    const sesion = await ctx.db.get(sessionId);
    if (sesion?.division !== undefined && sesion.division.pagadas < sesion.division.partes) {
      await ctx.db.patch(sesion._id, { division: { partes: sesion.division.partes, pagadas: sesion.division.pagadas + 1 } });
    }
  }
  return null;
}
