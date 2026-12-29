import { v } from "convex/values";
import { audit } from "./_lib/audit";
import { itemCobrado } from "./_lib/cobros";
import { itemsDeSesion } from "./_lib/comandas";
import { accessError } from "./_lib/errors";
import {
  CLAVE_INTENTOS_MAX,
  CLAVE_VENTANA_MS,
  COMENSALES_MAX,
  MESAS_MSG,
  DISPOSITIVOS_MAX,
  accesoAuditable,
  accesoDelToken,
  accesosDe,
  aleatorioHex,
  borrarDatosDeSesion,
  claveVisible,
  esDispositivo,
  esQrId,
  mesaPorQr,
  normalizarClave,
  normalizarReferencia,
  nuevaClaveMesa,
  pideClave,
  sesionAbierta,
  sesionAuditable,
  sesionDelAcceso,
  sha256Hex,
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
 * mesas-y-sesiones S2-S6, S8-S19: table sessions. Scanning the QR of a table is enough to enter
 * (ADR-003, 29/12/2026): `solicitar` opens the table if it was free and gives the device an `activo` access with a hashed token. A waiter
 * with `tables.open` can take a device out. `solicitar` never throws on business outcomes.
 */

/** The waiter's device generates it once per opening and reuses it on every retry (modo-offline). */
const CLAVE_APERTURA = /^[A-Za-z0-9_-]{16,64}$/;

const comensalesValidos = (n: number) => Number.isInteger(n) && n >= 1 && n <= COMENSALES_MAX;

/**
 * modo-offline: with `clave`, a retry of an opening already stored returns the same session.
 * A table the diners opened by scanning (`abiertaPor` absent) is taken over instead of rejected: the
 * waiter was opening it at the same time, or without connection. The first one to take it keeps it.
 */
export const abrir = authMutation({
  args: {
    mesaId: v.id("tables"),
    comensales: v.optional(v.number()),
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
    if (args.comensales !== undefined && !comensalesValidos(args.comensales)) throw accessError("INVALID_INPUT", MESAS_MSG.comensales);
    const referencia = normalizarReferencia(args.referencia);
    const antes = await sesionAbierta(ctx.db, mesa._id);
    if (antes !== null && antes.abiertaPor !== undefined) throw accessError("CONFLICT", MESAS_MSG.yaAbierta);
    let comensales = args.comensales;
    if (antes !== null && comensales !== undefined) {
      // The diners may already be more than the waiter counted: their names, parts and an earlier count are not undone.
      comensales = Math.max(comensales, antes.comensales ?? 0, antes.division?.partes ?? 0, (await personasDeSesion(ctx.db, antes._id)).length);
    }
    const datos = {
      ...(comensales !== undefined ? { comensales } : {}),
      ...(referencia !== undefined ? { referencia } : {}),
      ...(args.clave !== undefined ? { claveApertura: args.clave } : {}),
      abiertaPor: ctx.user._id,
    };
    let sessionId;
    if (antes === null) {
      sessionId = await ctx.db.insert("tableSessions", { tableId: mesa._id, estado: "abierta", ...datos, abiertaEn: Date.now(), clave: nuevaClaveMesa() });
    } else {
      sessionId = antes._id;
      await ctx.db.patch(sessionId, datos);
    }
    const sesion = (await ctx.db.get(sessionId))!;
    await audit(ctx, {
      accion: "tables.open",
      entidad: "tableSessions",
      id: sessionId,
      antes: antes === null ? null : sesionAuditable(antes),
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
    if (!comensalesValidos(args.comensales)) throw accessError("INVALID_INPUT", MESAS_MSG.comensales);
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
    // R13: nothing written about who sat here outlives the seating.
    await borrarDatosDeSesion(ctx, antes._id);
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

/** R15: the key the waiter can give to someone who arrives later; null while the table does not ask for it. */
export const clave = authQuery({
  args: { sessionId: v.id("tableSessions") },
  permission: "tables.open",
  handler: async (ctx, args) => {
    const s = await ctx.db.get(args.sessionId);
    return s === null ? null : claveVisible(ctx.db, s);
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
    // R15: whoever is taken out knows the key; without a new one, clearing the browser would be enough to come back.
    await ctx.db.patch(antes.sessionId, { clave: nuevaClaveMesa() });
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
  | { ok: false; motivo: "muchos" | "revocado" | "clave" | "clave_incorrecta" | "clave_bloqueada"; mensaje: string };

/**
 * A diner device enters a table: no approval, and a free table is opened on the spot (without comensales
 * or `abiertaPor`; audited with no user), so nobody has to wait for the waiter. Tokens are stored hashed, so an
 * earlier token can never be returned and every entry issues a fresh one; the device's previous
 * access in this session becomes `vencido` (one live access per device). A device the waiter took
 * out stays out of this session until the waiter allows it again (`permitir`).
 *
 * R15: once the table has consumption, a device that was never in this session needs the key of the table.
 */
export const solicitar = publicMutation({
  args: { qrId: v.string(), dispositivo: v.string(), clave: v.optional(v.string()) },
  handler: async (ctx, args): Promise<Solicitar> => {
    if (!esDispositivo(args.dispositivo)) throw accessError("INVALID_INPUT");
    if (!esQrId(args.qrId)) throw accessError("NOT_FOUND");
    const mesa = await mesaPorQr(ctx.db, args.qrId);
    if (mesa === null || !mesa.activa) throw accessError("NOT_FOUND");
    let sesion = await sesionAbierta(ctx.db, mesa._id);
    if (sesion === null) {
      const id = await ctx.db.insert("tableSessions", { tableId: mesa._id, estado: "abierta", abiertaEn: Date.now(), clave: nuevaClaveMesa() });
      sesion = (await ctx.db.get(id))!;
      await audit(ctx, { accion: "tables.open", entidad: "tableSessions", id, antes: null, despues: sesionAuditable(sesion) });
    }
    const accesos = await accesosDe(ctx.db, sesion._id);
    const propios = accesos.filter((a) => a.dispositivo === args.dispositivo);
    if (propios.some((a) => a.estado === "revocado")) {
      return { ok: false, motivo: "revocado", mensaje: MESAS_MSG.revocado };
    }
    const otros = accesos.filter((a) => a.estado === "activo" && a.dispositivo !== args.dispositivo);
    if (otros.length >= DISPOSITIVOS_MAX) return { ok: false, motivo: "muchos", mensaje: MESAS_MSG.muchos };
    const ahora = Date.now();
    if (propios.length === 0 && (await pideClave(ctx.db, sesion._id))) {
      let clave = sesion.clave;
      if (clave === undefined) {
        // Opened before the key existed: from here on the diners inside and the waiter see it.
        clave = nuevaClaveMesa();
        await ctx.db.patch(sesion._id, { clave });
      }
      const escrita = normalizarClave(args.clave ?? "");
      if (escrita === "") return { ok: false, motivo: "clave", mensaje: MESAS_MSG.pideClave };
      const previas = sesion.clavesFallidas;
      const fallidas = previas !== undefined && ahora - previas.desde < CLAVE_VENTANA_MS ? previas : { cantidad: 0, desde: ahora };
      if (fallidas.cantidad >= CLAVE_INTENTOS_MAX) return { ok: false, motivo: "clave_bloqueada", mensaje: MESAS_MSG.claveBloqueada };
      if (escrita !== clave) {
        await ctx.db.patch(sesion._id, { clavesFallidas: { ...fallidas, cantidad: fallidas.cantidad + 1 } });
        return { ok: false, motivo: "clave_incorrecta", mensaje: MESAS_MSG.claveIncorrecta };
      }
    }
    for (const a of propios) {
      if (a.estado === "activo" || a.estado === "pendiente") {
        await ctx.db.patch(a._id, { estado: "vencido", finalizadoEn: ahora });
      }
    }
    const token = aleatorioHex(32);
    await ctx.db.insert("tableAccesses", {
      sessionId: sesion._id,
      tokenHash: await sha256Hex(token),
      dispositivo: args.dispositivo,
      estado: "activo",
      creadoEn: ahora,
    });
    return { ok: true, token };
  },
});

export const estadoAcceso = publicQuery({
  args: { qrId: v.string(), token: v.string() },
  handler: async (ctx, args) => {
    const r = await accesoDelToken(ctx.db, args.qrId, args.token);
    return r === null ? null : { estado: r.estado };
  },
});

/** Undo of `revocar`: the device may enter again by scanning the QR. The old token stays dead. */
export const permitir = authMutation({
  args: { accesoId: v.id("tableAccesses") },
  permission: "tables.open",
  handler: async (ctx, args) => {
    const antes = await ctx.db.get(args.accesoId);
    if (antes === null) throw accessError("NOT_FOUND");
    if (antes.estado !== "revocado") throw accessError("INVALID_TRANSITION", MESAS_MSG.noRevocado);
    await ctx.db.patch(antes._id, { estado: "vencido", resueltoPor: ctx.user._id, resueltoEn: Date.now() });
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
    return { numero: r.mesa.numero, sector, comensales: r.sesion.comensales ?? null, abiertaEn: r.sesion.abiertaEn, clave: await claveVisible(ctx.db, r.sesion) };
  },
});
