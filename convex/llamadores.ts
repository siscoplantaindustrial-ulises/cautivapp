import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { audit } from "./_lib/audit";
import { accessError } from "./_lib/errors";
import { MOTIVOS, avisarLlamado, llamadosActivosDe } from "./_lib/llamados";
import { sesionAbierta } from "./_lib/mesas";
import { authMutation, authQuery, internalWebhookMutation, webhookAction } from "./_lib/wrappers";

const motivoValidator = v.union(v.literal("pedir_cuenta"), v.literal("quiero_pedir"), v.literal("necesito_algo"), v.literal("otro"));
const botonValidator = v.object({
  boton: v.union(v.literal("A"), v.literal("B"), v.literal("C"), v.literal("D")),
  codigo: v.string(),
  motivo: motivoValidator,
});
const BOTONES = ["A", "B", "C", "D"] as const;
const CODIGO_RF = /^[0-9A-F]{6}$/;
const SECRETO = /^[0-9a-f]{64}$/;
const ANTIRREBOTE_MS = 1_500;
const VENTANA_EMPAREJAMIENTO_MS = 120_000;

function hex(bytes: Uint8Array) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
function nuevoSecreto() {
  return hex(crypto.getRandomValues(new Uint8Array(32)));
}
async function sha256(texto: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return hex(new Uint8Array(digest));
}
function nombreValido(nombre: string) {
  const n = nombre.trim();
  if (!n || n.length > 60) throw accessError("INVALID_INPUT", "El nombre debe tener entre 1 y 60 caracteres.");
  return n;
}
function codigoValido(codigo: string) {
  const c = codigo.trim().toUpperCase();
  if (!CODIGO_RF.test(c)) throw accessError("INVALID_INPUT", "Cada código RF debe tener 6 caracteres hexadecimales.");
  return c;
}
/** Admin: registered ESP32 gateways. The bearer secret is only returned at creation. */
export const dispositivos = authQuery({
  args: {},
  permission: "settings.manage",
  handler: async (ctx) =>
    (await ctx.db.query("waiterDevices").collect())
      .sort((a, b) => b.creadoEn - a.creadoEn)
      .map((d) => ({ _id: d._id, nombre: d.nombre, activo: d.activo, creadoEn: d.creadoEn, ultimoUsoEn: d.ultimoUsoEn ?? null })),
});

/** eliminar-entidades S6: hard delete (nothing references a gateway by id); its bearer secret stops working (401). */
export const eliminarDispositivo = authMutation({
  args: { dispositivoId: v.id("waiterDevices") },
  permission: "settings.manage",
  handler: async (ctx, args) => {
    const antes = await ctx.db.get(args.dispositivoId);
    if (antes === null) throw accessError("NOT_FOUND");
    await ctx.db.delete(antes._id);
    await audit(ctx, {
      accion: "waiterDevices.delete",
      entidad: "waiterDevices",
      id: antes._id,
      antes: { nombre: antes.nombre, activo: antes.activo },
      despues: null,
    });
    return null;
  },
});

export const crearDispositivo = authMutation({
  args: { nombre: v.string() },
  permission: "settings.manage",
  handler: async (ctx, args) => {
    const nombre = nombreValido(args.nombre);
    const secreto = nuevoSecreto();
    const ahora = Date.now();
    const id = await ctx.db.insert("waiterDevices", {
      nombre,
      secretoHash: await sha256(secreto),
      activo: true,
      creadoEn: ahora,
    });
    await audit(ctx, {
      accion: "waiterDevices.configure",
      entidad: "waiterDevices",
      id,
      antes: null,
      despues: { nombre, activo: true },
    });
    return { id, secreto };
  },
});

export const actualizarDispositivo = authMutation({
  args: { dispositivoId: v.id("waiterDevices"), nombre: v.optional(v.string()), activo: v.optional(v.boolean()) },
  permission: "settings.manage",
  handler: async (ctx, args) => {
    if (args.nombre === undefined && args.activo === undefined) throw accessError("INVALID_INPUT");
    const antes = await ctx.db.get(args.dispositivoId);
    if (antes === null) throw accessError("NOT_FOUND");
    const cambios = {
      ...(args.nombre === undefined ? {} : { nombre: nombreValido(args.nombre) }),
      ...(args.activo === undefined ? {} : { activo: args.activo }),
    };
    await ctx.db.patch(antes._id, cambios);
    await audit(ctx, {
      accion: "waiterDevices.configure",
      entidad: "waiterDevices",
      id: antes._id,
      antes: { nombre: antes.nombre, activo: antes.activo },
      despues: { nombre: cambios.nombre ?? antes.nombre, activo: cambios.activo ?? antes.activo },
    });
    return null;
  },
});

/** Admin: one RF remote belongs to one table and has four independently configurable buttons. */
export const remotos = authQuery({
  args: {},
  permission: "tables.open",
  handler: async (ctx) => {
    const remotos = await ctx.db.query("waiterRemotes").collect();
    return Promise.all(
      remotos.sort((a, b) => a.nombre.localeCompare(b.nombre, "es")).map(async (r) => {
        const mesa = await ctx.db.get(r.tableId);
        const botones = await ctx.db
          .query("waiterRemoteButtons")
          .withIndex("by_remote", (q) => q.eq("remoteId", r._id))
          .collect();
        return {
          _id: r._id,
          nombre: r.nombre,
          tableId: r.tableId,
          mesaNumero: mesa?.numero ?? null,
          activo: r.activo,
          botones: botones.sort((a, b) => BOTONES.indexOf(a.boton) - BOTONES.indexOf(b.boton)).map((b) => ({
            _id: b._id,
            boton: b.boton,
            codigo: b.codigo,
            motivo: b.motivo,
          })),
        };
      }),
    );
  },
});

async function guardarBotones(
  ctx: Pick<MutationCtx, "db">,
  remoteId: Id<"waiterRemotes">,
  botones: { boton: "A" | "B" | "C" | "D"; codigo: string; motivo: typeof MOTIVOS[number] }[],
) {
  if (botones.length !== 4 || new Set(botones.map((b) => b.boton)).size !== 4 || BOTONES.some((b) => !botones.some((x) => x.boton === b))) {
    throw accessError("INVALID_INPUT", "Configurá exactamente los cuatro botones A, B, C y D.");
  }
  const normalizados = botones.map((b) => ({ ...b, codigo: codigoValido(b.codigo) }));
  if (new Set(normalizados.map((b) => b.codigo)).size !== 4) {
    throw accessError("INVALID_INPUT", "Los cuatro códigos del control tienen que ser distintos.");
  }
  const existentes = await ctx.db.query("waiterRemoteButtons").collect();
  for (const b of normalizados) {
    const otro = existentes.find((x) => x.codigo === b.codigo && x.remoteId !== remoteId);
    if (otro) throw accessError("CONFLICT", `El código ${b.codigo} ya está asignado a otro control.`);
  }
  const actuales = await ctx.db.query("waiterRemoteButtons").withIndex("by_remote", (q) => q.eq("remoteId", remoteId)).collect();
  for (const actual of actuales) {
    const nuevo = normalizados.find((b) => b.boton === actual.boton)!;
    await ctx.db.patch(actual._id, { codigo: nuevo.codigo, motivo: nuevo.motivo, activo: true });
  }
  for (const b of normalizados) {
    if (!actuales.some((x) => x.boton === b.boton)) {
      await ctx.db.insert("waiterRemoteButtons", { remoteId, ...b, activo: true });
    }
  }
  return normalizados;
}

export const guardarRemoto = authMutation({
  args: {
    remotoId: v.optional(v.id("waiterRemotes")),
    nombre: v.string(),
    tableId: v.id("tables"),
    activo: v.optional(v.boolean()),
    botones: v.array(botonValidator),
    /** Closes this pairing (estado "completo") once the remote is saved. */
    emparejamientoId: v.optional(v.id("waiterPairings")),
  },
  permission: "settings.manage",
  handler: async (ctx, args) => {
    const nombre = nombreValido(args.nombre);
    const mesa = await ctx.db.get(args.tableId);
    if (mesa === null || mesa.eliminada === true || !mesa.activa) throw accessError("NOT_FOUND");
    if (args.emparejamientoId !== undefined && (await ctx.db.get(args.emparejamientoId)) === null) throw accessError("NOT_FOUND");
    let remotoId = args.remotoId;
    let antes: unknown = null;
    if (remotoId === undefined) {
      remotoId = await ctx.db.insert("waiterRemotes", { nombre, tableId: args.tableId, activo: args.activo ?? true, creadoEn: Date.now() });
    } else {
      const remoto = await ctx.db.get(remotoId);
      if (remoto === null) throw accessError("NOT_FOUND");
      antes = { nombre: remoto.nombre, tableId: remoto.tableId, activo: remoto.activo };
      await ctx.db.patch(remotoId, { nombre, tableId: args.tableId, activo: args.activo ?? remoto.activo });
    }
    const botones = await guardarBotones(ctx, remotoId, args.botones);
    const despues = { nombre, tableId: args.tableId, activo: args.activo ?? true, botones };
    await audit(ctx, { accion: "waiterRemotes.configure", entidad: "waiterRemotes", id: remotoId, antes, despues });
    if (args.emparejamientoId !== undefined) {
      const emparejamiento = await ctx.db.get(args.emparejamientoId);
      if (emparejamiento?.estado === "activo") await ctx.db.patch(emparejamiento._id, { estado: "completo" });
    }
    return { id: remotoId };
  },
});

export const eliminarRemoto = authMutation({
  args: { remotoId: v.id("waiterRemotes") },
  permission: "settings.manage",
  handler: async (ctx, args) => {
    const remoto = await ctx.db.get(args.remotoId);
    if (remoto === null) throw accessError("NOT_FOUND");
    const botones = await ctx.db.query("waiterRemoteButtons").withIndex("by_remote", (q) => q.eq("remoteId", remoto._id)).collect();
    for (const b of botones) await ctx.db.delete(b._id);
    await ctx.db.delete(remoto._id);
    await audit(ctx, {
      accion: "waiterRemotes.configure",
      entidad: "waiterRemotes",
      id: remoto._id,
      antes: { nombre: remoto.nombre, tableId: remoto.tableId, activo: remoto.activo, botones },
      despues: null,
    });
    return null;
  },
});

/** Admin: starts a guided pairing (A -> D). Only one is active at a time: starting another cancels the previous one. */
export const iniciarEmparejamiento = authMutation({
  args: { nombre: v.string(), tableId: v.id("tables"), remotoId: v.optional(v.id("waiterRemotes")) },
  permission: "settings.manage",
  handler: async (ctx, args) => {
    const nombre = nombreValido(args.nombre);
    const mesa = await ctx.db.get(args.tableId);
    if (mesa === null || !mesa.activa) throw accessError("NOT_FOUND");
    if (args.remotoId !== undefined && (await ctx.db.get(args.remotoId)) === null) throw accessError("NOT_FOUND");
    for (const previo of await ctx.db.query("waiterPairings").withIndex("by_estado", (q) => q.eq("estado", "activo")).collect()) {
      await ctx.db.patch(previo._id, { estado: "cancelado" });
      await audit(ctx, {
        accion: "waiterRemotes.pair", entidad: "waiterPairings", id: previo._id,
        antes: { estado: "activo", capturas: previo.capturas.length }, despues: { estado: "cancelado" },
      });
    }
    const ahora = Date.now();
    const id = await ctx.db.insert("waiterPairings", {
      nombre, tableId: args.tableId, ...(args.remotoId === undefined ? {} : { remotoId: args.remotoId }),
      iniciadoEn: ahora, expiraEn: ahora + VENTANA_EMPAREJAMIENTO_MS, estado: "activo", capturas: [],
    });
    await audit(ctx, {
      accion: "waiterRemotes.pair", entidad: "waiterPairings", id,
      antes: null, despues: { estado: "activo", nombre, tableId: args.tableId, remotoId: args.remotoId ?? null },
    });
    return id;
  },
});

export const cancelarEmparejamiento = authMutation({
  args: { emparejamientoId: v.id("waiterPairings") },
  permission: "settings.manage",
  handler: async (ctx, args) => {
    const antes = await ctx.db.get(args.emparejamientoId);
    if (antes === null) throw accessError("NOT_FOUND");
    if (antes.estado === "activo") {
      await ctx.db.patch(antes._id, { estado: "cancelado" });
      await audit(ctx, {
        accion: "waiterRemotes.pair", entidad: "waiterPairings", id: antes._id,
        antes: { estado: "activo", capturas: antes.capturas.length }, despues: { estado: "cancelado" },
      });
    }
    return null;
  },
});

/** Live pairing state for the panel. "expirado" is derived (activo past expiraEn); the UI counts down from expiraEn. */
export const emparejamiento = authQuery({
  args: { emparejamientoId: v.id("waiterPairings") },
  permission: "settings.manage",
  handler: async (ctx, args) => {
    const e = await ctx.db.get(args.emparejamientoId);
    if (e === null) throw accessError("NOT_FOUND");
    return {
      estado: e.estado === "activo" && e.expiraEn <= Date.now() ? ("expirado" as const) : e.estado,
      nombre: e.nombre,
      tableId: e.tableId,
      remotoId: e.remotoId ?? null,
      expiraEn: e.expiraEn,
      capturas: e.capturas,
      siguienteBoton: BOTONES[e.capturas.length] ?? null,
      aviso: e.aviso ?? null,
    };
  },
});

/** Device ingress: validates a one-time-issued bearer token, maps the RF code and creates a normal waiterCall. */
export const registrarEvento = internalWebhookMutation({
  args: { secreto: v.string(), codigo: v.string() },
  handler: async (ctx, args) => {
    if (!SECRETO.test(args.secreto)) return { estado: "no_autorizado" as const };
    let codigo: string;
    try {
      codigo = codigoValido(args.codigo);
    } catch {
      return { estado: "codigo_invalido" as const };
    }
    const secretoHash = await sha256(args.secreto);
    const dispositivo = await ctx.db.query("waiterDevices").withIndex("by_secreto_hash", (q) => q.eq("secretoHash", secretoHash)).unique();
    if (dispositivo === null || !dispositivo.activo) return { estado: "no_autorizado" as const };
    const ahora = Date.now();
    await ctx.db.patch(dispositivo._id, { ultimoUsoEn: ahora });
    const boton = await ctx.db.query("waiterRemoteButtons").withIndex("by_codigo", (q) => q.eq("codigo", codigo)).unique();
    const emparejamiento = (await ctx.db.query("waiterPairings").withIndex("by_estado", (q) => q.eq("estado", "activo")).collect())
      .find((p) => p.expiraEn > ahora);
    if (emparejamiento !== undefined) {
      if (emparejamiento.capturas.some((c) => c.codigo === codigo)) return { estado: "emparejado_repetido" as const };
      if (boton !== null && boton.remoteId !== emparejamiento.remotoId) {
        const duenio = await ctx.db.get(boton.remoteId);
        await ctx.db.patch(emparejamiento._id, { aviso: `Ese botón ya es del control ${duenio?.nombre ?? "otro"}` });
      } else {
        const capturado = BOTONES[emparejamiento.capturas.length];
        const capturas = [...emparejamiento.capturas, { boton: capturado, codigo }];
        await ctx.db.patch(emparejamiento._id, {
          capturas, aviso: undefined, ...(capturas.length === BOTONES.length ? { estado: "completo" as const } : {}),
        });
        return { estado: "emparejado" as const, boton: capturado };
      }
    }
    if (boton === null || !boton.activo) return { estado: "sin_configurar" as const };
    const remoto = await ctx.db.get(boton.remoteId);
    if (remoto === null || !remoto.activo) return { estado: "sin_configurar" as const };
    if (boton.ultimoEventoEn !== undefined && ahora - boton.ultimoEventoEn < ANTIRREBOTE_MS) {
      return { estado: "repetido" as const };
    }
    await ctx.db.patch(boton._id, { ultimoEventoEn: ahora });
    const mesa = await ctx.db.get(remoto.tableId);
    if (mesa === null || mesa.eliminada === true || !mesa.activa) return { estado: "mesa_inactiva" as const };
    const sesion = await sesionAbierta(ctx.db, mesa._id);
    if (sesion === null) return { estado: "mesa_cerrada" as const };
    const existente = (await llamadosActivosDe(ctx.db, sesion._id)).find((c) => c.motivo === boton.motivo && c.pagoId === undefined);
    if (existente !== undefined) return { estado: "duplicado" as const };
    const id = await ctx.db.insert("waiterCalls", {
      sessionId: sesion._id,
      tableId: mesa._id,
      motivo: boton.motivo,
      ...(boton.motivo === "otro" ? { texto: "Llamador físico" } : {}),
      origen: "dispositivo",
      estado: "activo",
      creadoEn: ahora,
    });
    await avisarLlamado(ctx, { _id: id, motivo: boton.motivo }, mesa.numero);
    return { estado: "creado" as const };
  },
});

/** Public HTTPS ingress. The secret is accepted only as an Authorization bearer token. */
export const evento = webhookAction(async (ctx, request) => {
  const auth = request.headers.get("authorization") ?? "";
  const match = /^Bearer ([0-9a-f]{64})$/i.exec(auth);
  if (!match) return Response.json({ error: "unauthorized" }, { status: 401 });
  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (contentLength > 256) return Response.json({ error: "payload_too_large" }, { status: 413 });
  let body: unknown;
  try {
    const raw = await request.text();
    if (raw.length > 256) return Response.json({ error: "payload_too_large" }, { status: 413 });
    body = JSON.parse(raw);
  } catch {
    return Response.json({ error: "invalid_json" }, { status: 400 });
  }
  if (typeof body !== "object" || body === null || typeof (body as { codigo?: unknown }).codigo !== "string") {
    return Response.json({ error: "invalid_payload" }, { status: 400 });
  }
  const resultado = await ctx.runMutation(internal.llamadores.registrarEvento, {
    secreto: match[1].toLowerCase(),
    codigo: (body as { codigo: string }).codigo,
  });
  if (resultado.estado === "no_autorizado") return Response.json({ error: "unauthorized" }, { status: 401 });
  if (resultado.estado === "sin_configurar") return Response.json({ error: "unknown_code" }, { status: 404 });
  if (resultado.estado === "mesa_cerrada" || resultado.estado === "mesa_inactiva") return Response.json({ error: resultado.estado }, { status: 409 });
  if (resultado.estado === "codigo_invalido") return Response.json({ error: "invalid_code" }, { status: 400 });
  if (resultado.estado === "emparejado") return Response.json({ ok: true, estado: resultado.estado, boton: resultado.boton }, { status: 200 });
  return Response.json({ ok: true, estado: resultado.estado }, { status: 200 });
});
