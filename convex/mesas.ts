import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import type { DatabaseReader } from "./_generated/server";
import { audit } from "./_lib/audit";
import { encolarAviso } from "./_lib/avisos";
import { itemCobrado } from "./_lib/cobros";
import { itemsDeSesion } from "./_lib/comandas";
import { accessError } from "./_lib/errors";
import {
  AVISO_VENTANA_MS,
  COMENSALES_MAX,
  MESAS_MSG,
  PENDIENTES_MAX,
  accesoAuditable,
  accesoDelToken,
  accesosDe,
  aleatorioHex,
  esDispositivo,
  esQrId,
  mesaPorQr,
  normalizarReferencia,
  pendientesDe,
  sesionAbierta,
  sesionAuditable,
  sesionDelAcceso,
  sha256Hex,
  solicitudVencida,
  tieneSaldoPendiente,
} from "./_lib/mesas";
import { cuentaDeSesion } from "./_lib/cuenta";
import { viva } from "./_lib/salon";
import { asociarReserva } from "./_lib/reservasMesa";
import { personasDeSesion } from "./_lib/personas";
import { asegurarSinPagoEnCurso, PAGOS_MESA_MSG } from "./_lib/pagosMesa";
import { cancelarLlamadosDeSesion } from "./_lib/llamados";
import { authMutation, authQuery, publicMutation, publicQuery } from "./_lib/wrappers";
import { anularItemVivo } from "./orders";

/**
 * mesas-y-sesiones S2-S6, S8-S19 (L11: no code): table sessions; a diner's device requests
 * entry with `solicitar` (a `pendiente` access with a hashed token) and a waiter with
 * `tables.open` accepts or rejects it. `solicitar` never throws on business outcomes.
 */

/** The waiter's device generates it once per opening and reuses it on every retry (modo-offline). */
const CLAVE_APERTURA = /^[A-Za-z0-9_-]{16,64}$/;

/** modo-offline: with `clave`, a retry of an opening already stored returns the same session. */
export const abrir = authMutation({
  args: {
    mesaId: v.id("tables"),
    comensales: v.number(),
    referencia: v.optional(v.string()),
    reservaId: v.optional(v.id("reservations")),
    clave: v.optional(v.string()),
  },
  permission: "tables.open",
  handler: async (ctx, args) => {
    if (args.clave !== undefined) {
      if (!CLAVE_APERTURA.test(args.clave)) throw accessError("INVALID_INPUT", MESAS_MSG.claveApertura);
      const previa = await ctx.db
        .query("tableSessions")
        .withIndex("by_clave_apertura", (q) => q.eq("claveApertura", args.clave))
        .first();
      if (previa !== null) {
        if (previa.tableId !== args.mesaId) throw accessError("CONFLICT", MESAS_MSG.claveAperturaUsada);
        return { sessionId: previa._id };
      }
    }
    const mesa = viva(await ctx.db.get(args.mesaId));
    if (!mesa.activa) throw accessError("INVALID_INPUT", MESAS_MSG.inactiva);
    if (!Number.isInteger(args.comensales) || args.comensales < 1 || args.comensales > COMENSALES_MAX) {
      throw accessError("INVALID_INPUT", MESAS_MSG.comensales);
    }
    const referencia = normalizarReferencia(args.referencia);
    if ((await sesionAbierta(ctx.db, mesa._id)) !== null) throw accessError("CONFLICT", MESAS_MSG.yaAbierta);
    const sessionId = await ctx.db.insert("tableSessions", {
      tableId: mesa._id,
      estado: "abierta",
      comensales: args.comensales,
      ...(referencia !== undefined ? { referencia } : {}),
      ...(args.clave !== undefined ? { claveApertura: args.clave } : {}),
      abiertaPor: ctx.user._id,
      abiertaEn: Date.now(),
    });
    const sesion = (await ctx.db.get(sessionId))!;
    await audit(ctx, {
      accion: "tables.open",
      entidad: "tableSessions",
      id: sessionId,
      antes: null,
      despues: sesionAuditable(sesion),
    });
    // reservas S6: optionally the party's reservation; if it can not be linked the whole opening is rejected.
    if (args.reservaId !== undefined) await asociarReserva(ctx, sessionId, args.reservaId);
    return { sessionId };
  },
});

/**
 * pago-por-items S12 (L12): the waiter changes the comensales of an open table (more people arrive,
 * or the count was wrong). Never below the parts already fixed or the names already loaded. Audited
 * like the opening (`tables.open`, with the previous state in `antes`).
 */
export const cambiarComensales = authMutation({
  args: { mesaId: v.id("tables"), comensales: v.number() },
  permission: "tables.open",
  handler: async (ctx, args) => {
    const mesa = viva(await ctx.db.get(args.mesaId));
    if (!Number.isInteger(args.comensales) || args.comensales < 1 || args.comensales > COMENSALES_MAX) {
      throw accessError("INVALID_INPUT", MESAS_MSG.comensales);
    }
    const antes = await sesionAbierta(ctx.db, mesa._id);
    if (antes === null) throw accessError("CONFLICT", MESAS_MSG.sinSesion);
    if (antes.division !== undefined && args.comensales < antes.division.partes) {
      throw accessError("CONFLICT", MESAS_MSG.bajarPartes(antes.division.partes));
    }
    const nombres = (await personasDeSesion(ctx.db, antes._id)).length;
    if (args.comensales < nombres) throw accessError("CONFLICT", MESAS_MSG.bajarNombres(nombres));
    await ctx.db.patch(antes._id, { comensales: args.comensales });
    await audit(ctx, {
      accion: "tables.open",
      entidad: "tableSessions",
      id: antes._id,
      antes: sesionAuditable(antes),
      despues: sesionAuditable((await ctx.db.get(antes._id))!),
    });
    return { comensales: args.comensales };
  },
});

/**
 * The waiter sets, changes or clears the optional referencia of an open table (e.g. "Cordero", who asked
 * for it). Same permission and audit as opening (`tables.open`, with the previous state in `antes`).
 */
export const cambiarReferencia = authMutation({
  args: { mesaId: v.id("tables"), referencia: v.string() },
  permission: "tables.open",
  handler: async (ctx, args) => {
    const mesa = viva(await ctx.db.get(args.mesaId));
    const referencia = normalizarReferencia(args.referencia);
    const antes = await sesionAbierta(ctx.db, mesa._id);
    if (antes === null) throw accessError("CONFLICT", MESAS_MSG.sinSesion);
    // Patching a field with `undefined` removes it, which is how a cleared referencia is stored.
    await ctx.db.patch(antes._id, { referencia });
    await audit(ctx, {
      accion: "tables.open",
      entidad: "tableSessions",
      id: antes._id,
      antes: sesionAuditable(antes),
      despues: sesionAuditable((await ctx.db.get(antes._id))!),
    });
    return { referencia: referencia ?? null };
  },
});

export const cerrar = authMutation({
  args: { sessionId: v.id("tableSessions"), motivo: v.optional(v.string()) },
  permission: "tables.close",
  handler: async (ctx, args) => {
    // The audit rejects a motivo over 500 characters without a message: say it here, before any write.
    const motivo = args.motivo?.trim() ?? "";
    if (motivo.length > 500) throw accessError("INVALID_INPUT", MESAS_MSG.motivoLargo);
    const antes = await ctx.db.get(args.sessionId);
    if (antes === null) throw accessError("NOT_FOUND");
    if (antes.estado !== "abierta") throw accessError("INVALID_TRANSITION", MESAS_MSG.cerrada);
    // pago-en-mesa (L4): never close with an active hold or a payment in progress.
    await asegurarSinPagoEnCurso(ctx.db, antes._id, PAGOS_MESA_MSG.cierre);
    // mesas-y-sesiones S7: what the kitchen has not prepared yet is voided by itself (same path and
    // audit as a manual void, so totals and promo uses stay right) and leaves the queue. Items of an
    // already paid order stay: voiding them needs a refund first.
    for (const { order, item, anulado } of await itemsDeSesion(ctx.db, antes._id)) {
      if (anulado || (item.estadoPreparacion !== "pendiente" && item.estadoPreparacion !== "en_preparacion")) continue;
      if (await itemCobrado(ctx, item._id)) continue;
      // re-read: an earlier void of the same order may have moved it.
      await anularItemVivo(ctx, (await ctx.db.get(order._id)) ?? order, item, MESAS_MSG.motivoAutomatico);
    }
    // The motivo is demanded only for balance that survives the auto-void (same transaction: a rejection rolls the voids back).
    if (motivo === "" && (await tieneSaldoPendiente(ctx.db, antes._id))) {
      throw accessError("INVALID_INPUT", MESAS_MSG.saldo);
    }
    const ahora = Date.now();
    await ctx.db.patch(antes._id, {
      estado: "cerrada",
      cerradaPor: ctx.user._id,
      cerradaEn: ahora,
      ...(motivo !== "" ? { motivoCierre: motivo } : {}),
    });
    for (const a of await accesosDe(ctx.db, antes._id)) {
      if (a.estado === "activo" || a.estado === "pendiente") {
        await ctx.db.patch(a._id, { estado: "vencido", finalizadoEn: ahora });
      }
    }
    // llamar-mozo S6 R3: closing the table cancels its active waiter calls.
    await cancelarLlamadosDeSesion(ctx, antes._id, ahora);
    const despues = (await ctx.db.get(antes._id))!;
    await audit(ctx, {
      accion: "tables.close",
      entidad: "tableSessions",
      id: antes._id,
      antes: sesionAuditable(antes),
      despues: sesionAuditable(despues),
      ...(motivo !== "" ? { motivo } : {}),
    });
    return null;
  },
});

export const dispositivos = authQuery({
  args: { sessionId: v.id("tableSessions") },
  permission: "tables.open",
  handler: async (ctx, args) => {
    const todos = await accesosDe(ctx.db, args.sessionId);
    return todos.map((a) => ({ _id: a._id, estado: a.estado, creadoEn: a.creadoEn }));
  },
});

export const revocar = authMutation({
  args: { accesoId: v.id("tableAccesses") },
  permission: "tables.open",
  handler: async (ctx, args) => {
    const antes = await ctx.db.get(args.accesoId);
    if (antes === null) throw accessError("NOT_FOUND");
    if (antes.estado !== "activo") throw accessError("INVALID_TRANSITION", MESAS_MSG.accesoInactivo);
    const ahora = Date.now();
    await ctx.db.patch(antes._id, { estado: "revocado", finalizadoEn: ahora });
    await audit(ctx, {
      accion: "tables.revokeAccess",
      entidad: "tableAccesses",
      id: antes._id,
      antes: { sessionId: antes.sessionId, estado: antes.estado, creadoEn: antes.creadoEn },
      despues: { sessionId: antes.sessionId, estado: "revocado", creadoEn: antes.creadoEn, finalizadoEn: ahora },
    });
    return null;
  },
});

export const porQr = publicQuery({
  args: { qrId: v.string() },
  handler: async (ctx, args) => {
    if (!esQrId(args.qrId)) return null;
    const mesa = await mesaPorQr(ctx.db, args.qrId);
    if (mesa === null || !mesa.activa) return null;
    return { numero: mesa.numero, abierta: (await sesionAbierta(ctx.db, mesa._id)) !== null };
  },
});

type Solicitar =
  | { ok: true; token: string }
  | { ok: false; motivo: "sin_sesion" | "muchos"; mensaje: string };

/**
 * A diner device asks to enter the open session of a table. Tokens are stored hashed, so an
 * earlier token can never be returned: every request issues a fresh token. Re-request rules:
 * - the device's previous `pendiente` access in this session becomes `vencido` (one pending
 *   request per device; scanning again replaces it and does not count twice toward the cap);
 * - a device that already has an `activo` access may ask again (it may have lost its
 *   localStorage token); the old access stays valid until the new request is accepted, then
 *   `aceptar` revokes it.
 */
export const solicitar = publicMutation({
  args: { qrId: v.string(), dispositivo: v.string() },
  handler: async (ctx, args): Promise<Solicitar> => {
    if (!esDispositivo(args.dispositivo)) throw accessError("INVALID_INPUT");
    if (!esQrId(args.qrId)) throw accessError("NOT_FOUND");
    const mesa = await mesaPorQr(ctx.db, args.qrId);
    if (mesa === null || !mesa.activa) throw accessError("NOT_FOUND");
    const sesion = await sesionAbierta(ctx.db, mesa._id);
    if (sesion === null) return { ok: false, motivo: "sin_sesion", mensaje: MESAS_MSG.sinSesion };
    const ahora = Date.now();
    const pendientes = await pendientesDe(ctx.db, sesion._id, ahora);
    const propias = pendientes.filter((a) => a.dispositivo === args.dispositivo);
    if (pendientes.length - propias.length >= PENDIENTES_MAX) {
      return { ok: false, motivo: "muchos", mensaje: MESAS_MSG.muchos };
    }
    for (const a of await accesosDe(ctx.db, sesion._id)) {
      if (a.estado === "pendiente" && a.dispositivo === args.dispositivo) {
        await ctx.db.patch(a._id, { estado: "vencido", finalizadoEn: ahora });
      }
    }
    const token = aleatorioHex(32);
    await ctx.db.insert("tableAccesses", {
      sessionId: sesion._id,
      tokenHash: await sha256Hex(token),
      dispositivo: args.dispositivo,
      estado: "pendiente",
      creadoEn: ahora,
    });
    await encolarAviso(
      ctx,
      {
        clave: `mesa.ingreso:${sesion._id}:${Math.floor(ahora / AVISO_VENTANA_MS)}`,
        titulo: "Quieren entrar a la mesa",
        cuerpo: `Mesa ${mesa.numero}`,
        url: "/mozo",
      },
      [sesion.abiertaPor],
    );
    return { ok: true, token };
  },
});

export const estadoAcceso = publicQuery({
  args: { qrId: v.string(), token: v.string() },
  handler: async (ctx, args) => {
    const r = await accesoDelToken(ctx.db, args.qrId, args.token, Date.now());
    return r === null ? null : { estado: r.estado };
  },
});

export const solicitudes = authQuery({
  args: { sessionId: v.id("tableSessions") },
  permission: "tables.open",
  handler: async (ctx, args) => {
    const filas = await pendientesDe(ctx.db, args.sessionId, Date.now());
    return filas.map((a) => ({ _id: a._id, solicitadoEn: a.creadoEn }));
  },
});

async function pendienteOError(ctx: { db: DatabaseReader }, id: Id<"tableAccesses">) {
  const antes = await ctx.db.get(id);
  if (antes === null) throw accessError("NOT_FOUND");
  if (antes.estado !== "pendiente" || solicitudVencida(antes, Date.now())) {
    throw accessError("INVALID_TRANSITION", MESAS_MSG.noPendiente);
  }
  return antes;
}

export const aceptar = authMutation({
  args: { accesoId: v.id("tableAccesses") },
  permission: "tables.open",
  handler: async (ctx, args) => {
    const antes = await pendienteOError(ctx, args.accesoId);
    const ahora = Date.now();
    // The same device keeps a single active access per session.
    for (const a of await accesosDe(ctx.db, antes.sessionId)) {
      if (a._id !== antes._id && a.estado === "activo" && a.dispositivo === antes.dispositivo) {
        await ctx.db.patch(a._id, { estado: "revocado", finalizadoEn: ahora });
      }
    }
    await ctx.db.patch(antes._id, { estado: "activo", resueltoPor: ctx.user._id, resueltoEn: ahora });
    await audit(ctx, {
      accion: "tables.acceptAccess",
      entidad: "tableAccesses",
      id: antes._id,
      antes: accesoAuditable(antes),
      despues: accesoAuditable((await ctx.db.get(antes._id))!),
    });
    return null;
  },
});

export const rechazar = authMutation({
  args: { accesoId: v.id("tableAccesses") },
  permission: "tables.open",
  handler: async (ctx, args) => {
    const antes = await pendienteOError(ctx, args.accesoId);
    const ahora = Date.now();
    await ctx.db.patch(antes._id, { estado: "rechazado", resueltoPor: ctx.user._id, resueltoEn: ahora, finalizadoEn: ahora });
    await audit(ctx, {
      accion: "tables.rejectAccess",
      entidad: "tableAccesses",
      id: antes._id,
      antes: accesoAuditable(antes),
      despues: accesoAuditable((await ctx.db.get(antes._id))!),
    });
    return null;
  },
});

/**
 * cuenta-en-vivo S4 S6: the live bill of the diner's session. The session comes from the access
 * token (never from the client); revoked, pending, foreign or closed reads as null.
 */
export const cuenta = publicQuery({
  args: { qrId: v.string(), token: v.string() },
  handler: async (ctx, args) => {
    const r = await sesionDelAcceso(ctx.db, args.qrId, args.token);
    if (r === null) return null;
    // promos S12 (lines overridden by promos-2x1-claro L5): the diner sees one discount line per promo (`promos`), never which promo an item got.
    const cuenta = await cuentaDeSesion(ctx.db, r.sesion._id);
    return {
      ...cuenta,
      items: cuenta.items.map((i) => {
        if (i.anulado || i.promo === undefined) return i;
        const { promo: _promo, ...sinPromo } = i;
        return sinPromo;
      }),
    };
  },
});

export const sesion = publicQuery({
  args: { qrId: v.string(), token: v.string() },
  handler: async (ctx, args) => {
    const r = await sesionDelAcceso(ctx.db, args.qrId, args.token);
    if (r === null) return null;
    const sector = r.mesa.sectorId === undefined ? null : ((await ctx.db.get(r.mesa.sectorId))?.nombre ?? null);
    return { numero: r.mesa.numero, sector, comensales: r.sesion.comensales, abiertaEn: r.sesion.abiertaEn };
  },
});
