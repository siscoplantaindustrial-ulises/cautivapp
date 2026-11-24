import { v } from "convex/values";
import { audit } from "./_lib/audit";
import { encolarAviso } from "./_lib/avisos";
import { accessError } from "./_lib/errors";
import {
  BLOQUEO_MS,
  COMENSALES_MAX,
  INTENTOS_POR_DISPOSITIVO,
  INTENTOS_POR_SESION,
  MESAS_MSG,
  VENTANA_DISPOSITIVO_MS,
  accesosDe,
  aleatorioHex,
  codigoNuevo,
  esCodigo,
  esDispositivo,
  esQrId,
  mesaPorQr,
  mismoHash,
  sesionAbierta,
  sesionAuditable,
  sesionDelAcceso,
  sha256Hex,
  tieneSaldoPendiente,
} from "./_lib/mesas";
import { authMutation, authQuery, publicMutation, publicQuery } from "./_lib/wrappers";

/**
 * mesas-y-sesiones S2-S6, S8-S19: table sessions with a hashed 6-digit code, public join by
 * QR id + code, per-device access tokens. `unirse` never throws on a wrong or locked code:
 * a throw would roll back the failed-attempt counters (L4).
 */

export const abrir = authMutation({
  args: { mesaId: v.id("tables"), comensales: v.number() },
  permission: "tables.open",
  handler: async (ctx, args) => {
    const mesa = await ctx.db.get(args.mesaId);
    if (mesa === null) throw accessError("NOT_FOUND");
    if (!mesa.activa) throw accessError("INVALID_INPUT", MESAS_MSG.inactiva);
    if (!Number.isInteger(args.comensales) || args.comensales < 1 || args.comensales > COMENSALES_MAX) {
      throw accessError("INVALID_INPUT", MESAS_MSG.comensales);
    }
    if ((await sesionAbierta(ctx.db, mesa._id)) !== null) throw accessError("CONFLICT", MESAS_MSG.yaAbierta);
    const { codigo, codigoHash, codigoSal } = await codigoNuevo();
    const sessionId = await ctx.db.insert("tableSessions", {
      tableId: mesa._id,
      estado: "abierta",
      comensales: args.comensales,
      codigoHash,
      codigoSal,
      fallidos: 0,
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
    return { sessionId, codigo };
  },
});

export const regenerarCodigo = authMutation({
  args: { sessionId: v.id("tableSessions") },
  permission: "tables.open",
  handler: async (ctx, args) => {
    const antes = await ctx.db.get(args.sessionId);
    if (antes === null) throw accessError("NOT_FOUND");
    if (antes.estado !== "abierta") throw accessError("INVALID_TRANSITION", MESAS_MSG.cerrada);
    const { codigo, codigoHash, codigoSal } = await codigoNuevo();
    await ctx.db.patch(antes._id, { codigoHash, codigoSal, fallidos: 0, bloqueadaHasta: undefined });
    await audit(ctx, {
      accion: "tables.regenerateCode",
      entidad: "tableSessions",
      id: antes._id,
      antes: sesionAuditable(antes),
      despues: sesionAuditable(antes),
    });
    return { codigo };
  },
});

export const cerrar = authMutation({
  args: { sessionId: v.id("tableSessions"), motivo: v.optional(v.string()) },
  permission: "tables.close",
  handler: async (ctx, args) => {
    const antes = await ctx.db.get(args.sessionId);
    if (antes === null) throw accessError("NOT_FOUND");
    if (antes.estado !== "abierta") throw accessError("INVALID_TRANSITION", MESAS_MSG.cerrada);
    const motivo = args.motivo?.trim() ?? "";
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
      if (a.estado === "activo") await ctx.db.patch(a._id, { estado: "vencido", finalizadoEn: ahora });
    }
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

type Unirse =
  | { ok: true; token: string }
  | { ok: false; motivo: "codigo" | "bloqueada" | "sin_sesion"; mensaje: string };

export const unirse = publicMutation({
  args: { qrId: v.string(), codigo: v.string(), dispositivo: v.string() },
  handler: async (ctx, args): Promise<Unirse> => {
    if (!esCodigo(args.codigo)) throw accessError("INVALID_INPUT", MESAS_MSG.codigoFormato);
    if (!esDispositivo(args.dispositivo)) throw accessError("INVALID_INPUT");
    if (!esQrId(args.qrId)) throw accessError("NOT_FOUND");
    const mesa = await mesaPorQr(ctx.db, args.qrId);
    if (mesa === null || !mesa.activa) throw accessError("NOT_FOUND");
    const sesion = await sesionAbierta(ctx.db, mesa._id);
    if (sesion === null) return { ok: false, motivo: "sin_sesion", mensaje: MESAS_MSG.sinSesion };
    const ahora = Date.now();
    const bloqueada: Unirse = { ok: false, motivo: "bloqueada", mensaje: MESAS_MSG.bloqueada };

    const disp = await ctx.db
      .query("tableJoinDevices")
      .withIndex("by_dispositivo", (q) => q.eq("dispositivo", args.dispositivo))
      .first();
    if (disp?.bloqueadoHasta !== undefined && disp.bloqueadoHasta > ahora) return bloqueada;

    let fallidos = sesion.fallidos;
    if (sesion.bloqueadaHasta !== undefined) {
      if (sesion.bloqueadaHasta > ahora) return bloqueada;
      fallidos = 0;
      await ctx.db.patch(sesion._id, { fallidos: 0, bloqueadaHasta: undefined });
    }

    const hash = await sha256Hex(sesion.codigoSal + args.codigo);
    if (!mismoHash(hash, sesion.codigoHash)) {
      fallidos += 1;
      let resultado: Unirse;
      if (fallidos >= INTENTOS_POR_SESION) {
        const bloqueadaHasta = ahora + BLOQUEO_MS;
        await ctx.db.patch(sesion._id, { fallidos, bloqueadaHasta });
        await encolarAviso(
          ctx,
          {
            clave: `mesa.bloqueada:${sesion._id}:${bloqueadaHasta}`,
            titulo: "Mesa bloqueada",
            cuerpo: `La mesa ${mesa.numero} se bloqueó por códigos incorrectos.`,
            url: "/mozo",
          },
          [sesion.abiertaPor],
        );
        resultado = bloqueada;
      } else {
        await ctx.db.patch(sesion._id, { fallidos });
        resultado = { ok: false, motivo: "codigo", mensaje: MESAS_MSG.incorrecto(INTENTOS_POR_SESION - fallidos) };
      }
      // per-device window
      if (disp === null) {
        await ctx.db.insert("tableJoinDevices", {
          dispositivo: args.dispositivo,
          fallidos: 1,
          ventanaDesde: ahora,
        });
      } else {
        const vencida = ahora - disp.ventanaDesde >= VENTANA_DISPOSITIVO_MS;
        const n = vencida ? 1 : disp.fallidos + 1;
        await ctx.db.patch(disp._id, {
          fallidos: n,
          ventanaDesde: vencida ? ahora : disp.ventanaDesde,
          bloqueadoHasta: n >= INTENTOS_POR_DISPOSITIVO ? ahora + BLOQUEO_MS : undefined,
        });
      }
      return resultado;
    }

    for (const a of await accesosDe(ctx.db, sesion._id)) {
      if (a.estado === "activo" && a.dispositivo === args.dispositivo) {
        await ctx.db.patch(a._id, { estado: "revocado", finalizadoEn: ahora });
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

export const sesion = publicQuery({
  args: { qrId: v.string(), token: v.string() },
  handler: async (ctx, args) => {
    const r = await sesionDelAcceso(ctx.db, args.qrId, args.token);
    if (r === null) return null;
    const sector = r.mesa.sectorId === undefined ? null : ((await ctx.db.get(r.mesa.sectorId))?.nombre ?? null);
    return { numero: r.mesa.numero, sector, comensales: r.sesion.comensales, abiertaEn: r.sesion.abiertaEn };
  },
});
