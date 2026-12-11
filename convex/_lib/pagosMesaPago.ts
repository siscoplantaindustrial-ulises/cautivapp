import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader, MutationCtx } from "../_generated/server";
import { cuentaDeSesion } from "./cuenta";
import { accessError } from "./errors";
import { assertMonto, camino, type CodigoRevision } from "./pagos";
import { consumirReserva, type FormaPago, liberarReservaDePago, reservarPago, vincularPagoAReserva } from "./pagosMesa";
import { nuevaClave, pagoOnlineDisponible, VENCE_MESA_MS } from "./pagosOrden";
import { pagosDeSesion } from "./pagosSesion";

/**
 * pago-en-mesa T2 (ADR-010, S1 S5-S9): Mercado Pago for a table session. A table payment is a
 * `payments` row with `sessionId` (anchored to a mesa order) that consumes a balance hold. The
 * amount is always computed here (R1); Mercado Pago charges `monto + propina`, the tip stays apart.
 */

export const PAGOS_MESA_ONLINE_MSG = {
  clave: "La clave de pago no es válida.",
  tardio: "pago tardío con excedente en la mesa",
  tienePedido: "Ya tenés un pedido de pago esperando al mozo. Cancelalo para pagar con Mercado Pago.",
  tieneMp: "Ya tenés un pago con Mercado Pago pendiente. Cancelalo para pedir otro.",
  cobrado: "Mercado Pago ya cobró este pago: no se puede cancelar. Se aplica a la mesa.",
  procesando: "El pago se está procesando en Mercado Pago. Esperá el resultado antes de cancelar.",
  noDisponible: "Ese pago ya no está disponible.",
  sinMercadoPago: "El pago online no está disponible por ahora. Pedile al mozo para pagar en la mesa.",
  ajeno: "Solo quien inició el pago puede cancelarlo: avisale al mozo.",
  noConfirmado: "No pudimos cancelar el pago en Mercado Pago. Probá de nuevo en unos minutos.",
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

/** T10 (S19): a Mercado Pago payment of this diner access that is not over yet (one open per access). */
export async function pagoMpAbiertoDe(db: DatabaseReader, sessionId: Id<"tableSessions">, accesoId: Id<"tableAccesses">): Promise<Doc<"payments"> | null> {
  const pagos = await pagosDeSesion(db, sessionId);
  return pagos.find((p) => esPagoMp(p) && p.accesoId === accesoId && ABIERTOS.includes(p.estado)) ?? null;
}

/** T10: an efectivo / tarjeta request of this diner access that still waits for the waiter. */
export async function pedidoAbiertoDe(db: DatabaseReader, sessionId: Id<"tableSessions">, accesoId: Id<"tableAccesses">): Promise<boolean> {
  const pagos = await pagosDeSesion(db, sessionId);
  return pagos.some((p) => (p.medio === "efectivo" || p.medio === "tarjeta") && p.accesoId === accesoId && p.estado === "pending");
}

/** Our own checkout attempts of a table (late-approval rows carry no reference). */
const esPagoMp = (p: Doc<"payments">) => p.sessionId !== undefined && p.medio === "mercadopago" && p.externalReference !== undefined;
const ABIERTOS: readonly Doc<"payments">["estado"][] = ["created", "pending", "processing"];

/**
 * S1 S5: starts a Mercado Pago payment of the table. In ONE mutation: quote (R1), hold (R4), the
 * session payment linked to the hold, and the scheduled creation of the Mercado Pago order
 * (`pagosOnline:crearOrden`). Idempotent per client key and session: a retry returns the same
 * payment and takes no saldo twice. S13: a changed saldo reserves nothing and returns the new amount.
 * T10 (S19): one open payment of any kind per diner access. With an open Mercado Pago payment of its own
 * (created / pending / processing) it returns THAT payment (same checkout), whatever the clave or amount;
 * with its own efectivo / tarjeta request waiting for the waiter it is rejected. To change the amount, cancel first.
 * The hold lives `VENCE_MESA_MS` (15 minutes, L16).
 */
export async function iniciarPagoMesa(
  ctx: MutationCtx,
  r: { sesion: Doc<"tableSessions">; acceso: Doc<"tableAccesses"> },
  a: FormaPago & { clave: string; montoConfirmado?: number },
): Promise<InicioPago> {
  const sesion = r.sesion;
  if (!CLAVE.test(a.clave)) throw accessError("INVALID_INPUT", PAGOS_MESA_ONLINE_MSG.clave);
  const idempotencyKey = `mesa:${sesion._id}:${a.clave}`;
  const previo = await ctx.db.query("payments").withIndex("by_idempotency_key", (q) => q.eq("idempotencyKey", idempotencyKey)).first();
  if (previo !== null) return resultado(previo);
  const propio = await pagoMpAbiertoDe(ctx.db, sesion._id, r.acceso._id);
  if (propio !== null) {
    // A checkout that never got its Mercado Pago order is retried, like `iniciarPagoOnline` does.
    if (propio.estado === "created" && propio.falloPreferencia !== undefined) {
      await ctx.db.patch(propio._id, { falloPreferencia: undefined, actualizadoEn: Date.now() });
      await ctx.scheduler.runAfter(0, internal.pagosOnline.crearOrden, { recordId: propio._id });
    }
    return resultado(propio);
  }
  if (await pedidoAbiertoDe(ctx.db, sesion._id, r.acceso._id)) throw accessError("CONFLICT", PAGOS_MESA_ONLINE_MSG.tienePedido);
  if (!pagoOnlineDisponible()) throw accessError("CONFLICT", PAGOS_MESA_ONLINE_MSG.sinMercadoPago);

  const now = Date.now();
  const q = await reservarPago(ctx, {
    sessionId: sesion._id,
    forma: a.forma,
    monto: a.monto,
    personaId: a.personaId,
    seleccion: a.seleccion,
    propina: a.propina,
    montoConfirmado: a.montoConfirmado,
    venceEn: now + VENCE_MESA_MS,
  });
  if (!q.ok) return q;
  assertMonto(q.monto);
  const id = await ctx.db.insert("payments", {
    orderId: await pedidoAncla(ctx, sesion._id),
    sessionId: sesion._id,
    balanceHoldId: q.holdId,
    accesoId: r.acceso._id,
    forma: a.forma,
    monto: q.monto,
    ...(q.propina > 0 ? { propina: q.propina } : {}),
    moneda: "ARS",
    medio: "mercadopago",
    estado: "created",
    idempotencyKey,
    externalReference: nuevaClave(),
    creadoEn: now,
    actualizadoEn: now,
  });
  await vincularPagoAReserva(ctx, q.holdId, id);
  await ctx.scheduler.runAfter(0, internal.pagosOnline.crearOrden, { recordId: id });
  return { ok: true, pagoId: id, monto: q.monto, propina: q.propina, total: q.monto + q.propina };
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

export type CancelacionMp = {
  pagoId: Id<"payments">;
  estado: Doc<"payments">["estado"];
  /** The payment was already over without money (cancelled, expired or rejected): nothing changed. */
  yaCancelado: boolean;
  /** The order is being cancelled at Mercado Pago (the result shows in the payment's state). */
  solicitada: boolean;
};

/** A request younger than this, still unanswered, is not scheduled again (a double tap). */
const CANCELACION_EN_CURSO_MS = 60_000;

/**
 * pago-en-mesa T10 (S19): cancels a pending Mercado Pago payment of the table. NEVER loses a real payment:
 * a payment with a Mercado Pago order is not cancelled here; the cancel is scheduled as an action
 * (\`pagosOnline:cancelarOrden\`) that cancels the order at Mercado Pago, reads it back and only then applies
 * the real state (cancelled, or approved if it was already charged). Only a \`created\` payment, which has no
 * Mercado Pago order, is cancelled at once: \`created → pending → cancelled\` through the closed transitions,
 * the hold released (an equal part is given back with it). Idempotent. \`quien\` is the diner (same access
 * only; another table is NOT_FOUND, another diner FORBIDDEN) or null for staff (the caller checks \`payments.register\`).
 */
export async function cancelarPagoMp(
  ctx: MutationCtx,
  pagoId: Id<"payments">,
  quien: { sesionId: Id<"tableSessions">; accesoId: Id<"tableAccesses"> } | null,
): Promise<CancelacionMp> {
  const p = await ctx.db.get(pagoId);
  if (p === null) throw accessError("NOT_FOUND");
  if (quien !== null && p.sessionId !== quien.sesionId) throw accessError("NOT_FOUND");
  if (!esPagoMp(p)) throw accessError("CONFLICT", PAGOS_MESA_ONLINE_MSG.noDisponible);
  if (quien !== null && p.accesoId !== quien.accesoId) throw accessError("FORBIDDEN", PAGOS_MESA_ONLINE_MSG.ajeno);
  const salida = (estado: Doc<"payments">["estado"], yaCancelado: boolean, solicitada: boolean): CancelacionMp => ({ pagoId: p._id, estado, yaCancelado, solicitada });
  if (p.estado === "cancelled" || p.estado === "expired" || p.estado === "rejected") return salida(p.estado, true, false);
  if (p.estado === "processing") throw accessError("CONFLICT", PAGOS_MESA_ONLINE_MSG.procesando);
  if (p.estado !== "created" && p.estado !== "pending") throw accessError("CONFLICT", PAGOS_MESA_ONLINE_MSG.cobrado);
  const now = Date.now();
  if (p.mpOrderId === undefined) {
    // No order at Mercado Pago, nothing to ask: walk the closed transitions and free the saldo.
    const pasos = camino(p.estado, "cancelled");
    if (pasos === null) throw accessError("INVALID_TRANSITION");
    await ctx.db.patch(p._id, { estado: "cancelled", cancelacion: { en: now }, actualizadoEn: now });
    await liberarReservaDePago(ctx, p);
    return salida("cancelled", false, false);
  }
  const previa = p.cancelacion;
  const enCurso = previa !== undefined && previa.rechazo === undefined && now - previa.en < CANCELACION_EN_CURSO_MS;
  if (!enCurso) {
    await ctx.db.patch(p._id, { cancelacion: { en: now }, actualizadoEn: now });
    await ctx.scheduler.runAfter(0, internal.pagosOnline.cancelarOrden, { recordId: p._id });
  }
  return salida("pending", false, true);
}

export type PagoMpAbierto = {
  _id: Id<"payments">;
  estado: "created" | "pending" | "processing";
  monto: number;
  propina: number;
  total: number;
  creadoEn: number;
  /** The checkout to continue with, only while it can still be paid. */
  checkoutUrl: string | null;
  falloPreferencia: boolean;
  /** A cancel was asked and Mercado Pago has not answered yet. */
  cancelando: boolean;
  /** Why the last cancel did not end cancelled (already charged, no answer from Mercado Pago). */
  rechazo: string | null;
  /** Staff view only: "Comensal N" of the access that started it. */
  comensal?: number;
};

/**
 * T10 (S19): the open Mercado Pago payments of a session, oldest first, for "Tenés un pago pendiente" (only the
 * diner's own with \`accesoId\`) and for the waiter's list (all of the table, with who started each).
 */
export async function pagosMpAbiertos(db: DatabaseReader, sessionId: Id<"tableSessions">, accesoId?: Id<"tableAccesses">): Promise<PagoMpAbierto[]> {
  const now = Date.now();
  const pagos = (await pagosDeSesion(db, sessionId))
    .filter((p) => esPagoMp(p) && ABIERTOS.includes(p.estado) && (accesoId === undefined || p.accesoId === accesoId))
    .sort((a, b) => a.creadoEn - b.creadoEn);
  const orden =
    accesoId === undefined
      ? (await db.query("tableAccesses").withIndex("by_session", (q) => q.eq("sessionId", sessionId)).collect()).sort((a, b) => a.creadoEn - b.creadoEn).map((a) => a._id)
      : [];
  return pagos.map((p) => ({
    _id: p._id,
    estado: p.estado as PagoMpAbierto["estado"],
    monto: p.monto,
    propina: p.propina ?? 0,
    total: p.monto + (p.propina ?? 0),
    creadoEn: p.creadoEn,
    checkoutUrl: p.estado === "pending" && (p.venceEn ?? 0) > now ? (p.checkoutUrl ?? null) : null,
    falloPreferencia: p.falloPreferencia !== undefined,
    cancelando: p.cancelacion !== undefined && p.cancelacion.rechazo === undefined,
    rechazo: p.cancelacion?.rechazo ?? null,
    ...(accesoId === undefined && p.accesoId !== undefined && orden.indexOf(p.accesoId) >= 0 ? { comensal: orden.indexOf(p.accesoId) + 1 } : {}),
  }));
}
