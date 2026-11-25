import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { accessError } from "./_lib/errors";
import {
  LLAMADOS_MSG,
  LLAMADO_ESPERA_MS,
  MOTIVOS,
  TEXTO_MAX,
  avisarLlamado,
  llamadosActivosDe,
} from "./_lib/llamados";
import { sesionDelAcceso } from "./_lib/mesas";
import { authMutation, authQuery, publicMutation, publicQuery } from "./_lib/wrappers";

/**
 * llamar-mozo: waiter calls. Diner functions are guarded by `sesionDelAcceso` (the same
 * access check as `mesas:cuenta`: the session comes from the token, never from the client;
 * revoked, pending, foreign or closed access is rejected). Staff functions need `calls.attend`.
 *
 * Decisions:
 * - S5 rate limit: 1 call per 30 s per access, counted from the last call the access
 *   *created* (cancelled ones count). A duplicate (R1) returns the existing call before the
 *   limit is checked and does not count as a new call.
 * - A second "Voy" on an `en_camino` call is rejected (INVALID_TRANSITION): first one wins.
 * - "Atendido" only from `en_camino` (S3: activo -> en_camino -> atendido); a call still
 *   `activo` must be answered with "Voy" first.
 */

const motivoValidator = v.union(
  v.literal(MOTIVOS[0]),
  v.literal(MOTIVOS[1]),
  v.literal(MOTIVOS[2]),
  v.literal(MOTIVOS[3]),
);

type Crear =
  | { ok: true; id: Id<"waiterCalls">; existente: boolean }
  | { ok: false; motivo: "muy_seguido"; mensaje: string; esperarMs: number };

/** Diner: create a call (R1 returns the active one for that table and motivo instead). */
export const crear = publicMutation({
  args: { qrId: v.string(), token: v.string(), motivo: motivoValidator, texto: v.optional(v.string()) },
  handler: async (ctx, args): Promise<Crear> => {
    const r = await sesionDelAcceso(ctx.db, args.qrId, args.token);
    if (r === null) throw accessError("NOT_FOUND");
    const texto = args.texto?.trim();
    if (args.motivo === "otro") {
      if (texto === undefined || texto === "" || texto.length > TEXTO_MAX) {
        throw accessError("INVALID_INPUT", LLAMADOS_MSG.texto);
      }
    } else if (args.texto !== undefined) {
      throw accessError("INVALID_INPUT", LLAMADOS_MSG.texto);
    }
    const { activos, enCamino } = await llamadosActivosDe(ctx.db, r.sesion._id);
    const existente = [...activos, ...enCamino].find((c) => c.motivo === args.motivo);
    if (existente !== undefined) return { ok: true, id: existente._id, existente: true };
    const ahora = Date.now();
    const ultimo = await ctx.db
      .query("waiterCalls")
      .withIndex("by_acceso", (q) => q.eq("accesoId", r.acceso._id))
      .order("desc")
      .first();
    if (ultimo !== null && ahora - ultimo.creadoEn < LLAMADO_ESPERA_MS) {
      return {
        ok: false,
        motivo: "muy_seguido",
        mensaje: LLAMADOS_MSG.muySeguido,
        esperarMs: LLAMADO_ESPERA_MS - (ahora - ultimo.creadoEn),
      };
    }
    const id = await ctx.db.insert("waiterCalls", {
      sessionId: r.sesion._id,
      tableId: r.mesa._id,
      motivo: args.motivo,
      ...(args.motivo === "otro" ? { texto } : {}),
      origen: "pantalla",
      estado: "activo",
      accesoId: r.acceso._id,
      creadoEn: ahora,
    });
    await avisarLlamado(ctx, { _id: id, motivo: args.motivo }, r.mesa.numero);
    return { ok: true, id, existente: false };
  },
});

/** Diner: cancel a call of the own session; only while `activo`. */
export const cancelar = publicMutation({
  args: { qrId: v.string(), token: v.string(), llamadoId: v.id("waiterCalls") },
  handler: async (ctx, args) => {
    const r = await sesionDelAcceso(ctx.db, args.qrId, args.token);
    if (r === null) throw accessError("NOT_FOUND");
    const c = await ctx.db.get(args.llamadoId);
    if (c === null || c.sessionId !== r.sesion._id) throw accessError("NOT_FOUND");
    if (c.estado !== "activo") throw accessError("INVALID_TRANSITION", LLAMADOS_MSG.noActivo);
    await ctx.db.patch(c._id, { estado: "cancelado", canceladoEn: Date.now() });
    return null;
  },
});

/** Diner (RF2): the session's calls with their estado, newest first; null without valid access. */
export const propios = publicQuery({
  args: { qrId: v.string(), token: v.string() },
  handler: async (ctx, args) => {
    const r = await sesionDelAcceso(ctx.db, args.qrId, args.token);
    if (r === null) return null;
    const todos = await ctx.db
      .query("waiterCalls")
      .withIndex("by_session_estado", (q) => q.eq("sessionId", r.sesion._id))
      .collect();
    return todos
      .sort((a, b) => b.creadoEn - a.creadoEn)
      .map((c) => ({
        _id: c._id,
        motivo: c.motivo,
        texto: c.texto ?? null,
        estado: c.estado,
        creadoEn: c.creadoEn,
      }));
  },
});

/** Staff: active (`activo`, `en_camino`) calls of every table, oldest first. */
export const activos = authQuery({
  args: {},
  permission: "calls.attend",
  handler: async (ctx) => {
    const filas = [
      ...(await ctx.db.query("waiterCalls").withIndex("by_estado", (q) => q.eq("estado", "activo")).collect()),
      ...(await ctx.db.query("waiterCalls").withIndex("by_estado", (q) => q.eq("estado", "en_camino")).collect()),
    ].sort((a, b) => a.creadoEn - b.creadoEn);
    return Promise.all(
      filas.map(async (c) => {
        const mesa = await ctx.db.get(c.tableId);
        const quien = c.enCaminoPor === undefined ? null : await ctx.db.get(c.enCaminoPor);
        return {
          _id: c._id,
          mesaId: c.tableId,
          mesaNumero: mesa?.numero ?? 0,
          motivo: c.motivo,
          texto: c.texto ?? null,
          estado: c.estado,
          creadoEn: c.creadoEn,
          enCaminoEn: c.enCaminoEn ?? null,
          enCaminoPor: quien === null ? null : (quien.nombre ?? null),
        };
      }),
    );
  },
});

/** Staff "Voy": activo -> en_camino. The first one wins; anyone after gets INVALID_TRANSITION. */
export const voy = authMutation({
  args: { llamadoId: v.id("waiterCalls") },
  permission: "calls.attend",
  handler: async (ctx, args) => {
    const c = await ctx.db.get(args.llamadoId);
    if (c === null) throw accessError("NOT_FOUND");
    if (c.estado !== "activo") throw accessError("INVALID_TRANSITION", LLAMADOS_MSG.noActivo);
    const ahora = Date.now();
    await ctx.db.patch(c._id, {
      estado: "en_camino",
      enCaminoPor: ctx.user._id,
      enCaminoEn: ahora,
      msHastaVoy: ahora - c.creadoEn,
    });
    return null;
  },
});

/** Staff "Atendido": en_camino -> atendido (any member with `calls.attend`). */
export const atendido = authMutation({
  args: { llamadoId: v.id("waiterCalls") },
  permission: "calls.attend",
  handler: async (ctx, args) => {
    const c = await ctx.db.get(args.llamadoId);
    if (c === null) throw accessError("NOT_FOUND");
    if (c.estado !== "en_camino") throw accessError("INVALID_TRANSITION", LLAMADOS_MSG.noEnCamino);
    const ahora = Date.now();
    await ctx.db.patch(c._id, {
      estado: "atendido",
      atendidoPor: ctx.user._id,
      atendidoEn: ahora,
      msHastaAtendido: ahora - c.creadoEn,
    });
    return null;
  },
});
