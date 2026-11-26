import { internal } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { reintentarRecibos } from "./recibos";
import { liberarReservaDePago } from "./pagosMesa";
import { cancelarPedidoImpago, esperaPago, MENSAJES_PAGO_ONLINE, VENCE_MS } from "./pagosOrden";

/**
 * pagos-mercadopago T7 (S8): what the reconciliation cron schedules, in bounded batches read
 * by index (never a scan over data that grows). It never calls Mercado Pago itself: it only
 * schedules the existing record actions, which ask the API and apply the result.
 *
 * Out of scope (known): a refund made directly in Mercado Pago is not reflected here; a 400
 * after Mercado Pago already refunded stays definitive (`devoluciones:enviar`); the search of
 * an attempt's payments reads one page (an attempt has few payments).
 */
export const CONCILIACION = {
  /** Most records per kind handled in one run. */
  lote: 50,
  /** Retry cap of an event or a refund (`intentos`). */
  maxIntentos: 10,
  /** A `recibido` event this old lost its schedule; also the idle time before a payment or refund is retried. */
  inactivoMs: 5 * 60_000,
  /** `vencer` is scheduled at `venceEn` by itself; the cron only picks up what it missed. */
  graciaVencimientoMs: 60_000,
  /** Unsigned deliveries are kept this long (L7), then purged. */
  rechazadosMs: 30 * 24 * 60 * 60_000,
} as const;

export type Resumen = {
  eventos: number;
  vencimientos: number;
  consultas: number;
  preferencias: number;
  pedidosCancelados: number;
  devoluciones: number;
  recibos: number;
  purgados: number;
};

/** S8 (a): `fallido` events under the cap, and `recibido` ones whose schedule was lost. */
async function eventos(ctx: MutationCtx, now: number): Promise<number> {
  const { lote, maxIntentos, inactivoMs } = CONCILIACION;
  const fallidos = await ctx.db
    .query("webhookEvents")
    .withIndex("by_estado_intentos", (q) => q.eq("estado", "fallido").lt("intentos", maxIntentos))
    .take(lote);
  const perdidos = await ctx.db
    .query("webhookEvents")
    .withIndex("by_estado_recibido", (q) => q.eq("estado", "recibido").lt("recibidoEn", now - inactivoMs))
    .take(lote);
  let n = 0;
  for (const e of [...fallidos, ...perdidos]) {
    if (!e.firmaValida || e.intentos >= maxIntentos) continue;
    await ctx.scheduler.runAfter(0, internal.pagosProceso.procesar, { recordId: e._id });
    n++;
  }
  return n;
}

/**
 * S8 (b): `pending` attempts past `venceEn` (a missed or failed expiry; `vencer` asks MP first).
 * pago-en-mesa S17: a diner's efectivo / tarjeta request is `pending` with NO `venceEn` and must wait for
 * the waiter or a cancel, never expire; `gt("venceEn", 0)` keeps those rows (no field) out of the range,
 * so they cannot even use up the batch.
 */
async function vencimientos(ctx: MutationCtx, now: number): Promise<number> {
  const vencidos = await ctx.db
    .query("payments")
    .withIndex("by_estado_vence", (q) => q.eq("estado", "pending").gt("venceEn", 0).lt("venceEn", now - CONCILIACION.graciaVencimientoMs))
    .take(CONCILIACION.lote);
  for (const p of vencidos) await ctx.scheduler.runAfter(0, internal.pagosOnline.vencer, { recordId: p._id });
  return vencidos.length;
}

/** S8 (c): `processing` attempts idle for a while are re-queried (`conciliacion:consultar`). */
async function consultas(ctx: MutationCtx, now: number): Promise<number> {
  const inactivos = await ctx.db
    .query("payments")
    .withIndex("by_estado_actualizado", (q) => q.eq("estado", "processing").lt("actualizadoEn", now - CONCILIACION.inactivoMs))
    .take(CONCILIACION.lote);
  for (const p of inactivos) await ctx.scheduler.runAfter(0, internal.conciliacion.consultar, { recordId: p._id });
  return inactivos.length;
}

/** Another attempt of the order that is (or will be) resolved by its own path. */
async function hayOtroAbierto(ctx: MutationCtx, intento: Doc<"payments">, now: number): Promise<boolean> {
  const todos = await ctx.db.query("payments").withIndex("by_order", (q) => q.eq("orderId", intento.orderId)).collect();
  return todos.some(
    (p) =>
      p._id !== intento._id &&
      p.medio === "mercadopago" &&
      p.externalReference !== undefined &&
      (p.estado === "pending" || p.estado === "processing" || (p.estado === "created" && now - p.creadoEn < VENCE_MS)),
  );
}

/**
 * S8 (d): `created` attempts (Mercado Pago order failed or never created), idle for a while.
 * - The order no longer waits: ignored. S12: a `created` attempt cannot move to expired or
 *   cancelled, so it stays; its `actualizadoEn` is bumped so it goes to the back of the index
 *   and cannot starve the batch.
 * - Younger than 30 minutes: the order is created again (idempotent by the attempt's key).
 * - Older, the order still waits and no other attempt is open: the order is cancelled (frees the
 *   vianda cupo); the attempt stays `created`.
 */
async function creados(ctx: MutationCtx, now: number): Promise<{ preferencias: number; cancelados: number }> {
  const inactivos = await ctx.db
    .query("payments")
    .withIndex("by_estado_actualizado", (q) => q.eq("estado", "created").lt("actualizadoEn", now - CONCILIACION.inactivoMs))
    .take(CONCILIACION.lote);
  let preferencias = 0;
  let cancelados = 0;
  for (const p of inactivos) {
    // pago-en-mesa: a table payment keeps its saldo in a hold, not an order that waits.
    if (p.sessionId !== undefined) {
      const hold = p.balanceHoldId === undefined ? null : await ctx.db.get(p.balanceHoldId);
      if (hold?.estado === "activa") {
        if (now - p.creadoEn < VENCE_MS) {
          await ctx.scheduler.runAfter(0, internal.pagosOnline.crearOrden, { recordId: p._id });
          preferencias++;
          continue;
        }
        // Its MP order can only have been created up to VENCE_MS after the attempt and lives VENCE_MS: after
        // twice that nothing can be paid or pending there, so the saldo is freed (ADR-004: nothing left to ask).
        if (now - p.creadoEn >= 2 * VENCE_MS) await liberarReservaDePago(ctx, p);
      }
      await ctx.db.patch(p._id, { actualizadoEn: now });
      continue;
    }
    const o = await ctx.db.get(p.orderId);
    if (o !== null && esperaPago(o)) {
      if (now - p.creadoEn < VENCE_MS) {
        await ctx.scheduler.runAfter(0, internal.pagosOnline.crearOrden, { recordId: p._id });
        preferencias++;
        continue;
      }
      if (!(await hayOtroAbierto(ctx, p, now))) {
        await cancelarPedidoImpago(ctx, o, MENSAJES_PAGO_ONLINE.vencido);
        cancelados++;
      }
    }
    await ctx.db.patch(p._id, { actualizadoEn: now });
  }
  return { preferencias, cancelados };
}

/** S8 (e): `pending` refunds under the cap, idle for a while (stable idempotency key per refund). */
async function devoluciones(ctx: MutationCtx, now: number): Promise<number> {
  const { lote, maxIntentos, inactivoMs } = CONCILIACION;
  const pendientes = await ctx.db
    .query("refunds")
    .withIndex("by_estado_intentos", (q) => q.eq("estado", "pending").lt("intentos", maxIntentos))
    .take(lote);
  let n = 0;
  for (const r of pendientes) {
    if (r.actualizadoEn > now - inactivoMs) continue;
    await ctx.scheduler.runAfter(0, internal.devoluciones.enviar, { recordId: r._id });
    n++;
  }
  return n;
}

/** L7: unsigned deliveries add one row per call; the old ones are purged (a batch per run). */
async function purgar(ctx: MutationCtx, now: number): Promise<number> {
  const viejos = await ctx.db
    .query("webhookEvents")
    .withIndex("by_estado_recibido", (q) => q.eq("estado", "rechazado").lt("recibidoEn", now - CONCILIACION.rechazadosMs))
    .take(CONCILIACION.lote);
  for (const e of viejos) await ctx.db.delete(e._id);
  return viejos.length;
}

export async function conciliar(ctx: MutationCtx): Promise<Resumen> {
  const now = Date.now();
  const { preferencias, cancelados } = await creados(ctx, now);
  return {
    eventos: await eventos(ctx, now),
    vencimientos: await vencimientos(ctx, now),
    consultas: await consultas(ctx, now),
    preferencias,
    pedidosCancelados: cancelados,
    devoluciones: await devoluciones(ctx, now),
    // recibo-pdf S12: settled payments and approved refunds still without a receipt.
    recibos: await reintentarRecibos(ctx, now),
    purgados: await purgar(ctx, now),
  };
}
