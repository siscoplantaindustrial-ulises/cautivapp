import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { v } from "convex/values";
import { audit } from "./audit";
import { avisarPedidoNuevo } from "./avisosPedido";
import { pedidoCobrado } from "./cobros";
import { cuentaConPedidos } from "./cuenta";
import { accessError } from "./errors";
import { assertMonto, type CodigoRevision, type MedioPago } from "./pagos";
import { programarReciboPago } from "./recibos";
import { liberarReservaDePago } from "./pagosMesa";
import { itemsDelPedido, subtotal } from "./pedidos";

/**
 * pagos-mercadopago T4 (S3, S5, S8, S9; L11): online payment of take-away and vianda orders.
 * An online order waits out of every staff view until one of its payments is `approved`
 * (`pagoAprobadoEn`); if no payment is approved in 30 minutes the attempt expires and the
 * order is cancelled. The amount is always computed here, never sent by the client.
 */

/** S9: how long an attempt stays open (also the checkout's own expiration). */
export const VENCE_MS = 30 * 60_000;

export const MENSAJES_PAGO_ONLINE = {
  noDisponible: "El pago online no está disponible por ahora. Podés pagar al retirar.",
  noEspera: "Este pedido no espera un pago online.",
  procesando: "Tu pago se está procesando. Esperá el resultado antes de cambiar el medio de pago.",
  procesandoCancelar: "Tu pago se está procesando. Esperá el resultado antes de cancelar.",
  yaPagado: "Este pedido ya está pagado. Para cancelarlo comunicate con el bar.",
  esperandoPago: "Este pedido todavía espera el pago online.",
  vencido: "El pago no se aprobó a tiempo",
  medioFalta: "Elegí cómo se cobró: efectivo o transferencia.",
  medioSobra: "Este pedido ya está pagado online: no se registra otro cobro.",
  yaCobrado: "Este pedido ya está cobrado.",
} as const;

/** Online payment is offered only once the deployment has its credentials (S10). */
export function pagoOnlineDisponible(): boolean {
  return (process.env.MP_ACCESS_TOKEN ?? "") !== "" && (process.env.SITE_URL ?? "") !== "";
}

const datosPago = (o: Doc<"orders">) => o.takeAway ?? o.vianda;

/** L11 (a): online, not cancelled and no payment approved yet: hidden from the staff. */
export function esperaPago(o: Doc<"orders">): boolean {
  const p = datosPago(o);
  return p !== undefined && p.pago === "online" && p.pagoAprobadoEn === undefined && o.estado !== "cancelado";
}

/** L11 (e): an online order whose payment was approved. */
export function pagadoOnline(o: Doc<"orders">): boolean {
  const p = datosPago(o);
  return p !== undefined && p.pago === "online" && p.pagoAprobadoEn !== undefined;
}

const intentosDe = (ctx: QueryCtx, orderId: Id<"orders">) =>
  ctx.db.query("payments").withIndex("by_order", (q) => q.eq("orderId", orderId)).collect();

/** Our own checkout attempts (late-approval rows from L4 D2 carry no reference). */
const esIntento = (p: Doc<"payments">) => p.medio === "mercadopago" && p.externalReference !== undefined;

/** An attempt that can still be paid or is still being prepared. */
const abierto = (p: Doc<"payments">, now: number) =>
  p.estado === "created" || p.estado === "processing" || (p.estado === "pending" && (p.venceEn ?? 0) > now);

const hayIntentoProcesando = (intentos: Doc<"payments">[]) => intentos.some((p) => esIntento(p) && p.estado === "processing");

/** S15 (L36): the customer cannot cancel while one of the order's online attempts is `processing`. */
export async function assertCancelableSinProcesando(ctx: QueryCtx, o: Doc<"orders">): Promise<void> {
  if (o.estado !== "cancelado" && hayIntentoProcesando(await intentosDe(ctx, o._id))) {
    throw accessError("CONFLICT", MENSAJES_PAGO_ONLINE.procesandoCancelar);
  }
}

/** S3: the amount of the order, from the server's own data (items or vianda price). */
export async function montoDelPedido(ctx: QueryCtx, o: Doc<"orders">): Promise<number> {
  if (o.vianda !== undefined) return o.vianda.precioUnitario * o.vianda.cantidad;
  return (await itemsDelPedido(ctx, o._id)).filter((i) => !i.anulado).reduce((a, i) => a + subtotal(i), 0);
}

export const nuevaClave = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
};

/**
 * S3 S11: opens (or reuses) the checkout attempt of an order that waits for its payment.
 * One open attempt per order: a `pending` one not expired is reused; a `created` one whose
 * Mercado Pago order failed is retried; otherwise a new attempt with a fresh `idempotencyKey` and
 * `externalReference`. The order is created by `pagosOnline:crearOrden`.
 */
export async function iniciarPagoOnline(ctx: MutationCtx, o: Doc<"orders">): Promise<void> {
  if (!esperaPago(o)) throw accessError("CONFLICT", MENSAJES_PAGO_ONLINE.noEspera);
  if (!pagoOnlineDisponible()) throw accessError("CONFLICT", MENSAJES_PAGO_ONLINE.noDisponible);
  const monto = await montoDelPedido(ctx, o);
  assertMonto(monto);
  const now = Date.now();
  const actual = (await intentosDe(ctx, o._id)).find((p) => esIntento(p) && abierto(p, now));
  if (actual !== undefined) {
    if (actual.estado === "created" && actual.falloPreferencia !== undefined) {
      await ctx.db.patch(actual._id, { falloPreferencia: undefined, actualizadoEn: now });
      await ctx.scheduler.runAfter(0, internal.pagosOnline.crearOrden, { recordId: actual._id });
    }
    return;
  }
  const id = await ctx.db.insert("payments", {
    orderId: o._id,
    monto,
    moneda: "ARS",
    medio: "mercadopago",
    estado: "created",
    idempotencyKey: nuevaClave(),
    externalReference: nuevaClave(),
    creadoEn: now,
    actualizadoEn: now,
  });
  await ctx.scheduler.runAfter(0, internal.pagosOnline.crearOrden, { recordId: id });
}

/** S12: every `pending` attempt of the order goes `cancelled` (nothing else can be cancelled). */
async function cancelarIntentos(ctx: MutationCtx, orderId: Id<"orders">, salvo?: Id<"payments">) {
  const now = Date.now();
  for (const p of await intentosDe(ctx, orderId)) {
    if (p._id !== salvo && esIntento(p) && p.estado === "pending") await ctx.db.patch(p._id, { estado: "cancelled", actualizadoEn: now });
  }
}

/**
 * Cancels an open take-away or vianda order: take-away items are voided, a vianda frees its
 * cupo (as the existing cancels do), and its `pending` attempts are cancelled. Used for
 * unpaid orders (customer cancel, expiry) and for a total refund (L30, see
 * `cancelarPedidoPorDevolucionTotal`); the caller decides that the order may be cancelled.
 */
export async function cancelarPedidoImpago(ctx: MutationCtx, o: Doc<"orders">, motivo: string): Promise<void> {
  if (o.vianda !== undefined) {
    const plato = await ctx.db.get(o.vianda.platoId);
    if (plato !== null) await ctx.db.patch(plato._id, { reservados: Math.max(0, plato.reservados - o.vianda.cantidad) });
  } else {
    for (const item of await itemsDelPedido(ctx, o._id)) {
      if (!item.anulado) await ctx.db.patch(item._id, { anulado: true, motivoAnulacion: motivo });
    }
  }
  await ctx.db.patch(o._id, { estado: "cancelado", motivoCancelacion: motivo });
  await cancelarIntentos(ctx, o._id);
}

/**
 * S8: the customer gives up paying online and pays at pickup. Not while a payment is being
 * processed; `pending` attempts are cancelled; a take-away order enters the queue now.
 */
export async function pasarAPagarEnElLocal(ctx: MutationCtx, o: Doc<"orders">): Promise<void> {
  if (!esperaPago(o)) throw accessError("CONFLICT", MENSAJES_PAGO_ONLINE.noEspera);
  const intentos = await intentosDe(ctx, o._id);
  if (hayIntentoProcesando(intentos)) throw accessError("CONFLICT", MENSAJES_PAGO_ONLINE.procesando);
  await cancelarIntentos(ctx, o._id);
  if (o.takeAway !== undefined) {
    await ctx.db.patch(o._id, { takeAway: { ...o.takeAway, pago: "al_retirar" } });
    const items = (await itemsDelPedido(ctx, o._id)).filter((i) => !i.anulado);
    await avisarPedidoNuevo(ctx, o, items);
  } else if (o.vianda !== undefined) {
    await ctx.db.patch(o._id, { vianda: { ...o.vianda, pago: "al_retirar" } });
  }
}

/**
 * S5 R2: what the customer sees of the online payment, from our own records only (the
 * return URL is never read). `checkoutUrl` only while the attempt can still be paid.
 */
export async function estadoPagoOnline(ctx: QueryCtx, o: Doc<"orders">) {
  const p = datosPago(o);
  if (p === undefined || p.pago !== "online") return null;
  const now = Date.now();
  const intentos = (await intentosDe(ctx, o._id)).filter(esIntento).sort((a, b) => b.creadoEn - a.creadoEn);
  const ultimo = intentos[0];
  return {
    aprobado: p.pagoAprobadoEn !== undefined,
    intento:
      ultimo === undefined
        ? null
        : {
            estado: ultimo.estado,
            checkoutUrl: ultimo.estado === "pending" && (ultimo.venceEn ?? 0) > now ? (ultimo.checkoutUrl ?? null) : null,
            falloPreferencia: ultimo.falloPreferencia !== undefined,
          },
  };
}

/**
 * T3 → T4 seam: what an approved payment does to its order. Called inside the mutation that
 * moves a payment to `approved` (and for a new approved row of a late approval), once per
 * approval. An online order waiting for its payment is released into the queue (the staff
 * "pedido nuevo" aviso fires now) and its other `pending` attempts are cancelled, so a second
 * checkout cannot charge it again. Returns a revision `{motivo, codigo}` when the money arrived for an
 * order that no longer waits for it (the owner decides, T6 refunds); null otherwise.
 */
export async function onPagoAprobado(ctx: MutationCtx, payment: Doc<"payments">): Promise<{ motivo: string; codigo: CodigoRevision } | null> {
  // pago-en-mesa (ADR-010): a session payment is anchored to a mesa order but is not ITS payment; it has its own approval.
  if (payment.sessionId !== undefined) return null;
  const o = await ctx.db.get(payment.orderId);
  const p = o === null ? undefined : datosPago(o);
  if (o === null || p === undefined) return null;
  if (o.estado === "cancelado") return { motivo: "aprobado sobre un pedido cancelado", codigo: "pedido_cancelado" };
  if (p.pago !== "online") return { motivo: "aprobado sobre un pedido que se cobra al retirar", codigo: "pedido_al_retirar" };
  if (p.pagoAprobadoEn !== undefined) return { motivo: "pago duplicado", codigo: "pago_duplicado" };
  const en = Date.now();
  if (o.takeAway !== undefined) {
    await ctx.db.patch(o._id, { takeAway: { ...o.takeAway, pagoAprobadoEn: en } });
    await avisarPedidoNuevo(ctx, o, (await itemsDelPedido(ctx, o._id)).filter((i) => !i.anulado));
  } else if (o.vianda !== undefined) {
    await ctx.db.patch(o._id, { vianda: { ...o.vianda, pagoAprobadoEn: en } });
  }
  await cancelarIntentos(ctx, o._id, payment._id);
  return null;
}

/** Whether the order of a closed attempt still waits for its payment (L4 D2). */
export async function pedidoEsperaPago(ctx: MutationCtx, payment: Doc<"payments">): Promise<boolean> {
  const o = await ctx.db.get(payment.orderId);
  return o !== null && esperaPago(o);
}

/**
 * S9 (L11 d): the attempt reached `venceEn` and Mercado Pago was already asked (its payments
 * applied by the caller). A `pending` attempt expires; the order is cancelled only if it still
 * waits and has no other open attempt. A `processing` attempt is left for T7.
 */
export async function vencerIntento(ctx: MutationCtx, paymentId: Id<"payments">): Promise<void> {
  const intento = await ctx.db.get(paymentId);
  const now = Date.now();
  if (intento === null || intento.estado !== "pending" || (intento.venceEn ?? Infinity) > now) return;
  await ctx.db.patch(intento._id, { estado: "expired", actualizadoEn: now });
  await liberarPedidoVencido(ctx, intento);
}

/**
 * S9: an attempt just expired (by our clock, or because Mercado Pago reported its order lapsed):
 * its order is cancelled only if it still waits and has no other open attempt.
 */
export async function liberarPedidoVencido(ctx: MutationCtx, intento: Doc<"payments">): Promise<void> {
  // pago-en-mesa: a table payment frees its balance hold (the order is not waiting for it).
  if (intento.sessionId !== undefined) return liberarReservaDePago(ctx, intento);
  const now = Date.now();
  const o = await ctx.db.get(intento.orderId);
  if (o === null || !esperaPago(o)) return;
  if ((await intentosDe(ctx, o._id)).some((p) => p._id !== intento._id && esIntento(p) && abierto(p, now))) return;
  await cancelarPedidoImpago(ctx, o, MENSAJES_PAGO_ONLINE.vencido);
}

/** S6: the means staff can register by hand (Mercado Pago only arrives through the webhook). */
export const medioManualValidator = v.union(v.literal("efectivo"), v.literal("transferencia"));

/**
 * S6 (L2): "entregar y cobrar" of a take-away or vianda order. An order paid online
 * (`pagoAprobadoEn`) is delivered as is and must NOT carry a `medio` (INVALID_INPUT: nothing
 * is collected twice). Any other order needs the `medio` ("efectivo" | "transferencia") and
 * gets one manual payment, inserted already `approved` (L4 D2) with the amount computed here,
 * who loaded it (R8) and a fresh `idempotencyKey`; it is audited (`payments.register`).
 * An order that already has an approved payment (or a legacy `cobradoEn`) is CONFLICT, so a
 * second charge never duplicates money (R3). The caller checks `payments.register`.
 */
export async function cobrarAlEntregar(
  ctx: MutationCtx & { user: { _id: Id<"users"> } },
  o: Doc<"orders">,
  medio: MedioPago | undefined,
): Promise<void> {
  if (pagadoOnline(o)) {
    if (medio !== undefined) throw accessError("INVALID_INPUT", MENSAJES_PAGO_ONLINE.medioSobra);
    return;
  }
  if (medio === undefined) throw accessError("INVALID_INPUT", MENSAJES_PAGO_ONLINE.medioFalta);
  if (await pedidoCobrado(ctx, o)) throw accessError("CONFLICT", MENSAJES_PAGO_ONLINE.yaCobrado);
  const monto = await montoDelPedido(ctx, o);
  assertMonto(monto);
  const now = Date.now();
  const id = await ctx.db.insert("payments", {
    orderId: o._id,
    monto,
    moneda: "ARS",
    medio,
    estado: "approved",
    idempotencyKey: `manual:${nuevaClave()}`,
    registradoPor: ctx.user._id,
    creadoEn: now,
    actualizadoEn: now,
  });
  // recibo-pdf S6 S12: the receipt of a manual payment is issued apart (scheduled).
  await programarReciboPago(ctx, id);
  await audit(ctx, {
    accion: "payments.register",
    entidad: "payments",
    id,
    antes: null,
    despues: { orderId: o._id, medio, monto, estado: "approved" },
  });
}

export const MENSAJES_COBRO_MESA = {
  sinSaldo: "La mesa no tiene saldo para cobrar.",
  enProceso: "La mesa tiene un pago en proceso: esperá a que se resuelva antes de cobrar.",
  saldoAFavor: "La mesa tiene saldo a favor: resolvelo con una devolución antes de cobrar.",
} as const;

/**
 * cuenta-en-vivo S10 (L3): the waiter collects the WHOLE saldo of an open table session by hand:
 * one `approved` payment per order for exactly that order's saldo (the same row shape as
 * `cobrarAlEntregar`, audited `payments.register`). Amounts come from the session bill
 * (`cuentaConPedidos`), never from the client. No partial amounts. No receipt is scheduled
 * (L3: no PDF for mesa; `emitirReciboPago` would not issue one for a mesa order anyway).
 * Rejected, with nothing written: a payment en proceso on the session (it could settle and
 * charge twice) or a saldo <= 0 (so a double tap does not charge twice). An order in credit (saldo < 0) rejects the whole collection
 * (CONFLICT), so the sum charged is always exactly the session saldo. Paid and cancelled orders get no payment. The caller checks `payments.register`.
 */
export async function cobrarSesion(
  ctx: MutationCtx & { user: { _id: Id<"users"> } },
  sessionId: Id<"tableSessions">,
  medio: MedioPago,
): Promise<{ pagos: number; total: number }> {
  const { cuenta, pedidos } = await cuentaConPedidos(ctx.db, sessionId);
  if (cuenta.enProceso > 0) throw accessError("CONFLICT", MENSAJES_COBRO_MESA.enProceso);
  if (cuenta.saldo <= 0) throw accessError("CONFLICT", MENSAJES_COBRO_MESA.sinSaldo);
  // Never charge more than the session saldo: an order in credit would make the sum exceed it.
  if (pedidos.some((p) => p.saldo < 0)) throw accessError("CONFLICT", MENSAJES_COBRO_MESA.saldoAFavor);
  let pagos = 0;
  let total = 0;
  for (const p of pedidos) {
    if (p.cancelado || p.saldo <= 0) continue;
    assertMonto(p.saldo);
    const now = Date.now();
    const id = await ctx.db.insert("payments", {
      orderId: p.orderId,
      monto: p.saldo,
      moneda: "ARS",
      medio,
      estado: "approved",
      idempotencyKey: `manual:${nuevaClave()}`,
      registradoPor: ctx.user._id,
      creadoEn: now,
      actualizadoEn: now,
    });
    await audit(ctx, {
      accion: "payments.register",
      entidad: "payments",
      id,
      antes: null,
      despues: { orderId: p.orderId, medio, monto: p.saldo, estado: "approved" },
    });
    pagos++;
    total += p.saldo;
  }
  // Invariant: what was charged is exactly the session saldo (a throw rolls the transaction back).
  if (total !== cuenta.saldo) throw new Error("cobrarSesion: el total cobrado no coincide con el saldo de la sesión");
  return { pagos, total };
}
