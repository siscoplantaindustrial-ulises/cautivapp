import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { accessError } from "./_lib/errors";
import { largoVisible } from "./_lib/texto";
import {
  LLAMADOS_MSG,
  LLAMADO_ESPERA_MS,
  MOTIVOS,
  TEXTO_MAX,
  avisarLlamado,
  llamadosActivosDe,
} from "./_lib/llamados";
import { MESAS_MSG, sesionDelAcceso } from "./_lib/mesas";
import { authMutation, publicMutation, publicQuery } from "./_lib/wrappers";

/**
 * llamar-mozo: waiter calls. Diner functions are guarded by `sesionDelAcceso` (the same
 * access check as `mesas:cuenta`: the session comes from the token, never from the client;
 * revoked, pending, foreign or closed access is rejected). Staff functions need `calls.attend`.
 *
 * Decisions:
 * - S5 rate limit: 1 call per 30 s per access, counted from the last call the access
 *   *created* (cancelled ones count). A duplicate (R1) returns the existing call before the
 *   limit is checked and does not count as a new call.
 * - S3 (L6): `activo` -> `atendido` by "Voy" (one per table, closes all its active calls) or
 *   `activo` -> `cancelado`. R1 dedupe only looks at `activo`, so right after Voy the diner can
 *   call again for the same motivo (the rate limit still applies).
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
      if (texto === undefined || texto === "" || largoVisible(texto) > TEXTO_MAX) {
        throw accessError("INVALID_INPUT", LLAMADOS_MSG.texto);
      }
    } else if (args.texto !== undefined) {
      throw accessError("INVALID_INPUT", LLAMADOS_MSG.texto);
    }
    // A payment-request call (pago-en-mesa S16) is also `otro` but is not the diner's own call: R1 ignores it.
    // A payment-request call (pago-en-mesa S16) is also `otro` but is not this diner's call: R1 ignores it.
    const existente = (await llamadosActivosDe(ctx.db, r.sesion._id)).find((c) => c.motivo === args.motivo && c.pagoId === undefined);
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
        atendidoEn: c.atendidoEn ?? null,
      }));
  },
});

/**
 * Staff "Voy" (S8, L6): one per table. Closes every `activo` call of the session as `atendido`
 * ("Voy lo cierra"), recording who and when; `msHastaVoy` is the time from creation (S7).
 * No active calls is an idempotent no-op (`atendidos: 0`): two waiters tapping together must
 * not fail. A session that is not open is rejected.
 */
export const voyMesa = authMutation({
  args: { sessionId: v.id("tableSessions") },
  permission: "calls.attend",
  handler: async (ctx, args) => {
    const sesion = await ctx.db.get(args.sessionId);
    if (sesion === null) throw accessError("NOT_FOUND");
    if (sesion.estado !== "abierta") throw accessError("INVALID_TRANSITION", MESAS_MSG.cerrada);
    const ahora = Date.now();
    const activos = await llamadosActivosDe(ctx.db, sesion._id);
    for (const c of activos) {
      await ctx.db.patch(c._id, {
        estado: "atendido",
        atendidoPor: ctx.user._id,
        atendidoEn: ahora,
        msHastaVoy: ahora - c.creadoEn,
      });
    }
    return { atendidos: activos.length };
  },
});
