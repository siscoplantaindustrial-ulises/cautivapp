import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { audit } from "./_lib/audit";
import { accessError } from "./_lib/errors";
import { type Linea, VIGENCIA_MS, lineasDeTrabajo } from "./_lib/impresion";
import { authMutation, authQuery, internalWebhookMutation, webhookAction } from "./_lib/wrappers";

/**
 * Kitchen printer: a small program on a PC of the bar (hardware/puente-impresora) polls
 * `/impresion/pendientes`, prints on a network printer and confirms on `/impresion/impreso`.
 */

const SECRETO = /^[0-9a-f]{64}$/;
/** The bridge polls every few seconds; its "last seen" is only written this often. */
const LATIDO_MS = 30_000;
const POR_TANDA = 10;
const ERROR_MAX = 120;

function hex(bytes: Uint8Array) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
async function sha256(texto: string) {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto))));
}
function nombreValido(nombre: string) {
  const n = nombre.trim();
  if (!n || n.length > 60) throw accessError("INVALID_INPUT", "El nombre debe tener entre 1 y 60 caracteres.");
  return n;
}
function sectoresValidos(sectores: Id<"productionSectors">[]) {
  if (sectores.length === 0) throw accessError("INVALID_INPUT", "Elegí al menos un sector para imprimir.");
  return [...new Set(sectores)];
}

export const dispositivos = authQuery({
  args: {},
  permission: "settings.manage",
  handler: async (ctx) => ({
    sectores: (await ctx.db.query("productionSectors").collect()).map((s) => ({ _id: s._id, nombre: s.nombre })),
    dispositivos: (await ctx.db.query("printDevices").collect()).map((d) => ({
      _id: d._id,
      nombre: d.nombre,
      activo: d.activo,
      sectores: d.sectores,
      ultimoUsoEn: d.ultimoUsoEn ?? null,
    })),
  }),
});

/** The bearer secret is only returned here. */
export const crearDispositivo = authMutation({
  args: { nombre: v.string(), sectores: v.array(v.id("productionSectors")) },
  permission: "settings.manage",
  handler: async (ctx, args) => {
    const nombre = nombreValido(args.nombre);
    const sectores = sectoresValidos(args.sectores);
    const secreto = hex(crypto.getRandomValues(new Uint8Array(32)));
    const id = await ctx.db.insert("printDevices", { nombre, sectores, secretoHash: await sha256(secreto), activo: true, creadoEn: Date.now() });
    await audit(ctx, { accion: "printDevices.configure", entidad: "printDevices", id, antes: null, despues: { nombre, activo: true, sectores } });
    return { id, secreto };
  },
});

export const actualizarDispositivo = authMutation({
  args: {
    dispositivoId: v.id("printDevices"),
    activo: v.optional(v.boolean()),
    sectores: v.optional(v.array(v.id("productionSectors"))),
  },
  permission: "settings.manage",
  handler: async (ctx, args) => {
    const antes = await ctx.db.get(args.dispositivoId);
    if (antes === null) throw accessError("NOT_FOUND");
    const cambios = {
      ...(args.activo === undefined ? {} : { activo: args.activo }),
      ...(args.sectores === undefined ? {} : { sectores: sectoresValidos(args.sectores) }),
    };
    await ctx.db.patch(antes._id, cambios);
    await audit(ctx, {
      accion: "printDevices.configure",
      entidad: "printDevices",
      id: antes._id,
      antes: { nombre: antes.nombre, activo: antes.activo, sectores: antes.sectores },
      despues: { nombre: antes.nombre, activo: cambios.activo ?? antes.activo, sectores: cambios.sectores ?? antes.sectores },
    });
    return null;
  },
});

export const eliminarDispositivo = authMutation({
  args: { dispositivoId: v.id("printDevices") },
  permission: "settings.manage",
  handler: async (ctx, args) => {
    const antes = await ctx.db.get(args.dispositivoId);
    if (antes === null) throw accessError("NOT_FOUND");
    await ctx.db.delete(antes._id);
    await audit(ctx, {
      accion: "printDevices.delete",
      entidad: "printDevices",
      id: antes._id,
      antes: { nombre: antes.nombre, activo: antes.activo },
      despues: null,
    });
    return null;
  },
});

/** For the kitchen screen: is the printer alive, what is waiting and what can be reprinted. `null` without a printer. */
export const estado = authQuery({
  args: {},
  permission: "orders.prepare",
  handler: async (ctx) => {
    const activas = (await ctx.db.query("printDevices").collect()).filter((d) => d.activo);
    if (activas.length === 0) return null;
    const desde = Date.now() - VIGENCIA_MS;
    const recientes = await ctx.db
      .query("printJobs")
      .withIndex("by_creado", (q) => q.gte("creadoEn", desde))
      .order("desc")
      .take(30);
    const filas = [];
    for (const t of recientes) {
      const lineas = await lineasDeTrabajo(ctx.db, t);
      if (lineas === null) continue;
      const order = await ctx.db.get(t.orderId);
      const sesion = order?.sessionId === undefined ? null : await ctx.db.get(order.sessionId);
      const mesa = sesion === null ? null : await ctx.db.get(sesion.tableId);
      filas.push({ _id: t._id, tipo: t.tipo, impreso: t.impreso, creadoEn: t.creadoEn, mesa: mesa?.numero ?? null });
    }
    return {
      ultimoUsoEn: Math.max(0, ...activas.map((d) => d.ultimoUsoEn ?? 0)) || null,
      error: activas.find((d) => d.error !== undefined)?.error ?? null,
      recientes: filas,
    };
  },
});

export const reimprimir = authMutation({
  args: { trabajoId: v.id("printJobs") },
  permission: "orders.prepare",
  handler: async (ctx, args) => {
    const t = await ctx.db.get(args.trabajoId);
    if (t === null) throw accessError("NOT_FOUND");
    await ctx.db.insert("printJobs", { orderId: t.orderId, tipo: t.tipo, itemIds: t.itemIds, impreso: false, reimpresion: true, creadoEn: Date.now() });
    return null;
  },
});

async function dispositivoDe(ctx: Pick<MutationCtx, "db">, secreto: string) {
  if (!SECRETO.test(secreto)) return null;
  const secretoHash = await sha256(secreto);
  const d = await ctx.db.query("printDevices").withIndex("by_secreto_hash", (q) => q.eq("secretoHash", secretoHash)).unique();
  return d === null || !d.activo ? null : d;
}

/** Bridge ingress: what is waiting to be printed, oldest first. It also reports the printer's last error. */
export const pendientes = internalWebhookMutation({
  args: { secreto: v.string(), error: v.optional(v.string()) },
  handler: async (ctx, args): Promise<{ trabajos: { id: Id<"printJobs">; lineas: Linea[] }[] } | null> => {
    const d = await dispositivoDe(ctx, args.secreto);
    if (d === null) return null;
    const ahora = Date.now();
    const error = args.error?.slice(0, ERROR_MAX) || undefined;
    if (error !== d.error || d.ultimoUsoEn === undefined || ahora - d.ultimoUsoEn >= LATIDO_MS) {
      await ctx.db.patch(d._id, { ultimoUsoEn: ahora, error });
    }
    const cola = await ctx.db
      .query("printJobs")
      .withIndex("by_impreso", (q) => q.eq("impreso", false).gte("creadoEn", ahora - VIGENCIA_MS))
      .collect();
    const trabajos = [];
    for (const t of cola) {
      const lineas = await lineasDeTrabajo(ctx.db, t);
      if (lineas !== null) trabajos.push({ id: t._id, lineas });
      if (trabajos.length === POR_TANDA) break;
    }
    return { trabajos };
  },
});

export const confirmar = internalWebhookMutation({
  args: { secreto: v.string(), trabajoId: v.string() },
  handler: async (ctx, args) => {
    if ((await dispositivoDe(ctx, args.secreto)) === null) return "no_autorizado" as const;
    const id = ctx.db.normalizeId("printJobs", args.trabajoId);
    const t = id === null ? null : await ctx.db.get(id);
    if (t === null) return "no_existe" as const;
    if (!t.impreso) await ctx.db.patch(t._id, { impreso: true, impresoEn: Date.now() });
    return "ok" as const;
  },
});

/** The secret is accepted only as an Authorization bearer token; bodies are tiny. */
async function leer(request: Request): Promise<{ secreto: string; body: Record<string, unknown> } | Response> {
  const match = /^Bearer ([0-9a-f]{64})$/i.exec(request.headers.get("authorization") ?? "");
  if (!match) return Response.json({ error: "unauthorized" }, { status: 401 });
  const raw = await request.text();
  if (raw.length > 512) return Response.json({ error: "payload_too_large" }, { status: 413 });
  try {
    const body: unknown = JSON.parse(raw || "{}");
    if (typeof body !== "object" || body === null) throw new Error();
    return { secreto: match[1].toLowerCase(), body: body as Record<string, unknown> };
  } catch {
    return Response.json({ error: "invalid_json" }, { status: 400 });
  }
}

export const httpPendientes = webhookAction(async (ctx, request) => {
  const r = await leer(request);
  if (r instanceof Response) return r;
  const resultado = await ctx.runMutation(internal.impresion.pendientes, {
    secreto: r.secreto,
    ...(typeof r.body.error === "string" ? { error: r.body.error } : {}),
  });
  if (resultado === null) return Response.json({ error: "unauthorized" }, { status: 401 });
  return Response.json(resultado);
});

export const httpImpreso = webhookAction(async (ctx, request) => {
  const r = await leer(request);
  if (r instanceof Response) return r;
  if (typeof r.body.id !== "string") return Response.json({ error: "invalid_payload" }, { status: 400 });
  const resultado = await ctx.runMutation(internal.impresion.confirmar, { secreto: r.secreto, trabajoId: r.body.id });
  if (resultado === "no_autorizado") return Response.json({ error: "unauthorized" }, { status: 401 });
  if (resultado === "no_existe") return Response.json({ error: "unknown_job" }, { status: 404 });
  return Response.json({ ok: true });
});
