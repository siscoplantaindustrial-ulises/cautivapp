import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { DatabaseReader } from "./_generated/server";
import { accessError } from "./_lib/errors";
import { MESAS_MSG, sesionAbierta, sesionDelAcceso } from "./_lib/mesas";
import { cotizarForma, dividirSesion, estadoDePago } from "./_lib/pagosMesa";
import { detalleFormaArgs, formaValidator, type Seleccion } from "./_lib/pagosMesaItems";
import { anularCobroManual, cobrarManualMesa, medioMesaValidator } from "./_lib/pagosMesaManual";
import { cancelarPedido as cancelarPedidoDeMesa, confirmarPedido as confirmarPedidoDeMesa, pedidosPendientes, pedirPagoMesa } from "./_lib/pagosMesaPedido";
import { cancelarPagoMp as cancelarPagoMpDeMesa, iniciarPagoMesa, pagosMpAbiertos } from "./_lib/pagosMesaPago";
import { authMutation, authQuery, publicMutation, publicQuery } from "./_lib/wrappers";

/**
 * pago-en-mesa T1 (ADR-010, S2-S5 S12-S14): what a diner with access sees and chooses before
 * paying the table. The session always comes from the access token (never from the client). The
 * client only picks the forma, the parts or the amount, and the tip (R1); the server computes the
 * amount. T2: `pagar` starts the Mercado Pago payment (hold + session payment + MP order).
 */

const forma = formaValidator;

type ArgsCotizar = {
  forma: "todo" | "partes" | "monto" | "persona" | "items";
  monto?: number;
  propina?: number;
  personaId?: Id<"sessionPersons">;
  seleccion?: Seleccion[];
};

/** The quote of a form for an open session; shared by the diner's `cotizar` and the waiter's `cotizarMesa`. */
async function cotizarDeSesion(db: DatabaseReader, sesion: Doc<"tableSessions">, args: ArgsCotizar) {
  const estado = await estadoDePago(db, sesion);
  const { lineas, recortado, ...q } = await cotizarForma(db, sesion, estado, {
    forma: args.forma,
    monto: args.monto,
    personaId: args.personaId,
    seleccion: args.seleccion,
    propina: args.propina,
  });
  const base = { ...q, disponible: estado.disponible, division: estado.division };
  if (args.forma !== "persona" && args.forma !== "items") return base;
  // pago-por-items: `items` is what the payment covers of each item; `recortado`: the saldo cut the selection (S7).
  return { ...base, items: lineas.map((l) => ({ itemId: l.itemId, numerador: l.numerador, denominador: l.denominador, monto: l.monto })), recortado };
}

/** R1 S8 S13: the amount for a forma, with the tip kept apart; recalculated on every read. Null without access. */
export const cotizar = publicQuery({
  args: { qrId: v.string(), token: v.string(), forma, monto: v.optional(v.number()), propina: v.optional(v.number()), ...detalleFormaArgs },
  handler: async (ctx, args) => {
    const r = await sesionDelAcceso(ctx.db, args.qrId, args.token);
    if (r === null) return null;
    return cotizarDeSesion(ctx.db, r.sesion, args);
  },
});

/**
 * pago-por-items T3: the same quote for the waiter, by table (the id comes from the URL, like `estadoDeMesa`). It is what
 * `cobrarManual` will charge for the same form. Null for a malformed id or a table without an open session.
 */
export const cotizarMesa = authQuery({
  args: { mesaId: v.string(), forma, monto: v.optional(v.number()), propina: v.optional(v.number()), ...detalleFormaArgs },
  permission: "payments.register",
  handler: async (ctx, args) => {
    const mesaId = ctx.db.normalizeId("tables", args.mesaId);
    if (mesaId === null) return null;
    const s = await sesionAbierta(ctx.db, mesaId);
    return s === null ? null : cotizarDeSesion(ctx.db, s, args);
  },
});

/**
 * S12: "falta" at once (saldo with holds taken off), the split ("faltan 2 de 3") and the derived "pagada"; `pedidos`: the
 * diner's own pending requests (S15 S17); `pagosMp` (T10, S19): the diner's own open Mercado Pago payment, with the checkout
 * to continue while it can be paid (at most one: one open payment per diner access).
 */
export const estado = publicQuery({
  args: { qrId: v.string(), token: v.string() },
  handler: async (ctx, args) => {
    const r = await sesionDelAcceso(ctx.db, args.qrId, args.token);
    if (r === null) return null;
    // S15 S17: the diner's own pending efectivo / tarjeta request(s), to show "esperando al mozo" + Cancelar.
    return {
      ...(await estadoDePago(ctx.db, r.sesion)),
      pedidos: await pedidosPendientes(ctx.db, r.sesion._id, r.acceso._id),
      pagosMp: await pagosMpAbiertos(ctx.db, r.sesion._id, r.acceso._id),
    };
  },
});

/** The same state for the waiter, by table, with every pending request (the id comes from the URL, like `comandas:cuenta`). */
export const estadoDeMesa = authQuery({
  args: { mesaId: v.string() },
  permission: "payments.register",
  handler: async (ctx, args) => {
    const mesaId = ctx.db.normalizeId("tables", args.mesaId);
    if (mesaId === null) return null;
    const s = await sesionAbierta(ctx.db, mesaId);
    // S15 S17: every pending efectivo / tarjeta request of the table (the waiter confirms or cancels them).
    // T10 (S19): every open Mercado Pago payment of the table (who / when / amount) for the waiter's "Cancelar".
    return s === null ? null : { ...(await estadoDePago(ctx.db, s)), pedidos: await pedidosPendientes(ctx.db, s._id), pagosMp: await pagosMpAbiertos(ctx.db, s._id) };
  },
});

/**
 * S3: the first diner who picks equal parts fixes how many people share the table; any diner can
 * change it while no part is paid or in progress. Participants 2 to min(30, comensales).
 */
export const dividir = publicMutation({
  args: { qrId: v.string(), token: v.string(), partes: v.number() },
  handler: async (ctx, args) => {
    const r = await sesionDelAcceso(ctx.db, args.qrId, args.token);
    if (r === null) throw accessError("NOT_FOUND");
    return dividirSesion(ctx.db, r.sesion, args.partes);
  },
});


/**
 * pago-en-mesa T5 (S11 S12): the waiter fixes or changes the equal split of the table's open
 * session, with the same rules as the diner's `dividir` (participants 2 to min(30, comensales), only while no part is
 * paid or in progress). Like it, not audited. The id comes from the URL, like `comandas:cuenta`.
 */
export const dividirMesa = authMutation({
  args: { mesaId: v.string(), partes: v.number() },
  permission: "payments.register",
  handler: async (ctx, args) => {
    const mesaId = ctx.db.normalizeId("tables", args.mesaId);
    const mesa = mesaId === null ? null : await ctx.db.get(mesaId);
    if (mesa === null) throw accessError("NOT_FOUND");
    const s = await sesionAbierta(ctx.db, mesa._id);
    if (s === null) throw accessError("CONFLICT", MESAS_MSG.sinSesion);
    return dividirSesion(ctx.db, s, args.partes);
  },
});

/**
 * pago-en-mesa T5 (S10 S11): the manual (efectivo / transferencia / tarjeta) payments of the table's open
 * session, oldest first, annulled ones and pending diner requests (S15) included, with who registered each (and who annulled it and
 * why). Mercado Pago payments are not listed. Null for a malformed id or a table without a session.
 */
export const cobrosDeMesa = authQuery({
  args: { mesaId: v.string() },
  permission: "payments.register",
  handler: async (ctx, args) => {
    const mesaId = ctx.db.normalizeId("tables", args.mesaId);
    if (mesaId === null) return null;
    const s = await sesionAbierta(ctx.db, mesaId);
    if (s === null) return null;
    const pagos = await ctx.db.query("payments").withIndex("by_session", (q) => q.eq("sessionId", s._id)).collect();
    const nombre = async (id: Id<"users"> | undefined) => (id === undefined ? "" : ((await ctx.db.get(id))?.nombre ?? ""));
    const manuales = pagos.filter((p) => p.medio === "efectivo" || p.medio === "transferencia" || p.medio === "tarjeta").sort((a, b) => a.creadoEn - b.creadoEn);
    return Promise.all(
      manuales.map(async (p) => ({
        _id: p._id,
        medio: p.medio,
        estado: p.estado,
        monto: p.monto,
        propina: p.propina ?? 0,
        creadoEn: p.creadoEn,
        registradoPor: await nombre(p.registradoPor),
        ...(p.estado === "annulled" ? { anuladoPor: await nombre(p.anuladoPor), motivoAnulacion: p.motivoAnulacion ?? "" } : {}),
      })),
    );
  },
});

/**
 * pago-en-mesa T2 (S1 S5 S8 S13): the diner pays the table with Mercado Pago. The server computes the
 * amount (R1) and, in this one mutation, reserves it (R4), creates the session payment and schedules
 * the Mercado Pago order. `clave` makes a retry return the same payment. With `montoConfirmado` a
 * saldo that changed comes back as `saldo_cambio` with the new amount and nothing is stored.
 * The checkout URL shows up in `pago` once Mercado Pago created the order.
 */
export const pagar = publicMutation({
  args: {
    qrId: v.string(),
    token: v.string(),
    clave: v.string(),
    forma,
    monto: v.optional(v.number()),
    propina: v.optional(v.number()),
    ...detalleFormaArgs,
    montoConfirmado: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const r = await sesionDelAcceso(ctx.db, args.qrId, args.token);
    if (r === null) throw accessError("NOT_FOUND");
    return iniciarPagoMesa(ctx, r, args);
  },
});

/**
 * pago-en-mesa T3 (S10, R8 R9; T7 S15: tarjeta too): the waiter registers efectivo, transferencia or tarjeta for the table's open
 * session: the whole saldo (`todo`), an equal part (`partes`) or an amount (`monto`), with an optional
 * tip kept apart (S8). The server computes the amount and never exceeds the saldo disponible. `clave`
 * makes a double tap return the first payment. The id comes from the URL, like `comandas:cuenta`.
 */
export const cobrarManual = authMutation({
  args: {
    mesaId: v.string(),
    medio: medioMesaValidator,
    clave: v.string(),
    forma,
    monto: v.optional(v.number()),
    propina: v.optional(v.number()),
    ...detalleFormaArgs,
  },
  permission: "payments.register",
  handler: async (ctx, args) => {
    const mesaId = ctx.db.normalizeId("tables", args.mesaId);
    const mesa = mesaId === null ? null : await ctx.db.get(mesaId);
    if (mesa === null) throw accessError("NOT_FOUND");
    const s = await sesionAbierta(ctx.db, mesa._id);
    if (s === null) throw accessError("CONFLICT", MESAS_MSG.sinSesion);
    return cobrarManualMesa(ctx, s._id, args);
  },
});

/**
 * pago-en-mesa T7 (S15 S16 S17): the diner asks to pay with efectivo or tarjeta. The server computes the
 * amount (R1) and, in one mutation, reserves it (R4), creates a `pending` payment linked to the hold and
 * calls the waiter ("Quiere pagar con efectivo: $ X", answerable with "Voy"). The hold is not freed by time;
 * the waiter's `confirmarPedido` ("Cobrado") or a cancel resolves it. `clave` makes a retry return the same
 * payment; one open request per diner. With `montoConfirmado` a changed saldo comes back as `saldo_cambio`.
 */
export const pedirPago = publicMutation({
  args: {
    qrId: v.string(),
    token: v.string(),
    clave: v.string(),
    medio: v.union(v.literal("efectivo"), v.literal("tarjeta")),
    forma,
    monto: v.optional(v.number()),
    propina: v.optional(v.number()),
    ...detalleFormaArgs,
    montoConfirmado: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const r = await sesionDelAcceso(ctx.db, args.qrId, args.token);
    if (r === null) throw accessError("NOT_FOUND");
    return pedirPagoMesa(ctx, r, args);
  },
});

/**
 * pago-en-mesa T7 (S15): the waiter's "Cobrado". Confirms a pending request: approved with `registradoPor`,
 * hold consumed (an equal part advances the split), llamado closed, `payments.register` audited. A double
 * tap returns the first result (`yaCobrado`); a cancelled request is rejected.
 */
export const confirmarPedido = authMutation({
  args: { pagoId: v.id("payments") },
  permission: "payments.register",
  handler: (ctx, args) => confirmarPedidoDeMesa(ctx, args.pagoId),
});

/**
 * pago-en-mesa T7 (S17): a waiter with `payments.register` cancels a pending request: payment cancelled,
 * hold released, llamado closed. Idempotent (`yaCancelado`); a confirmed request is rejected.
 */
export const cancelarPedido = authMutation({
  args: { pagoId: v.id("payments") },
  permission: "payments.register",
  handler: (ctx, args) => cancelarPedidoDeMesa(ctx, args.pagoId, null),
});

/** pago-en-mesa T7 (S17): the diner who made the request (same access) cancels it, with the same effects. */
export const cancelarMiPedido = publicMutation({
  args: { qrId: v.string(), token: v.string(), pagoId: v.id("payments") },
  handler: async (ctx, args) => {
    const r = await sesionDelAcceso(ctx.db, args.qrId, args.token);
    if (r === null) throw accessError("NOT_FOUND");
    return cancelarPedidoDeMesa(ctx, args.pagoId, { sesionId: r.sesion._id, accesoId: r.acceso._id });
  },
});

/**
 * pago-en-mesa T10 (S19): the diner who started a Mercado Pago payment cancels it (same access only; another diner of the
 * table is FORBIDDEN, another table NOT_FOUND). The order is cancelled at Mercado Pago first, so a payment already charged
 * is never lost: see `cancelarPagoMp` in `_lib/pagosMesaPago.ts`. `solicitada`: the result shows in `estado.pagosMp`.
 */
export const cancelarMiPagoMp = publicMutation({
  args: { qrId: v.string(), token: v.string(), pagoId: v.id("payments") },
  handler: async (ctx, args) => {
    const r = await sesionDelAcceso(ctx.db, args.qrId, args.token);
    if (r === null) throw accessError("NOT_FOUND");
    return cancelarPagoMpDeMesa(ctx, args.pagoId, { sesionId: r.sesion._id, accesoId: r.acceso._id });
  },
});

/** pago-en-mesa T10 (S19, L16): a waiter with `payments.register` cancels a pending Mercado Pago payment of the table, with the same rules. */
export const cancelarPagoMp = authMutation({
  args: { pagoId: v.id("payments") },
  permission: "payments.register",
  handler: (ctx, args) => cancelarPagoMpDeMesa(ctx, args.pagoId, null),
});

/**
 * pago-en-mesa T3 (S11, L2): an encargado or dueño annuls a manual table payment with a mandatory
 * motivo; it is audited and the mozo (without `payments.void`) cannot. Idempotent.
 */
export const anular = authMutation({
  args: { pagoId: v.id("payments"), motivo: v.string() },
  permission: "payments.void",
  handler: (ctx, args) => anularCobroManual(ctx, args.pagoId, args.motivo),
});

/** What the diner sees of one of the table's payments: its state and, while payable, the checkout. Null without access or for another session's payment. */
export const pago = publicQuery({
  args: { qrId: v.string(), token: v.string(), pagoId: v.id("payments") },
  handler: async (ctx, args) => {
    const r = await sesionDelAcceso(ctx.db, args.qrId, args.token);
    if (r === null) return null;
    const p = await ctx.db.get(args.pagoId);
    if (p === null || p.sessionId !== r.sesion._id) return null;
    const pagable = p.estado === "pending" && (p.venceEn ?? 0) > Date.now();
    return {
      estado: p.estado,
      monto: p.monto,
      propina: p.propina ?? 0,
      total: p.monto + (p.propina ?? 0),
      checkoutUrl: pagable ? (p.checkoutUrl ?? null) : null,
      falloPreferencia: p.falloPreferencia !== undefined,
    };
  },
});
