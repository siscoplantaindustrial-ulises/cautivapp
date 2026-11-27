import { v } from "convex/values";
import { audit } from "./_lib/audit";
import { listosDeSesion } from "./_lib/comandas";
import { accessError } from "./_lib/errors";
import { resumenLlamados } from "./_lib/llamados";
import { MESAS_MSG, accesosDe, pendientesDe, sesionAbierta } from "./_lib/mesas";
import { reservaDeMesa } from "./_lib/reservasMesa";
import {
  SALON_MSG,
  mesaPorNumero,
  nombreSector,
  nuevoQrId,
  sectorAsignable,
  validarNumero,
} from "./_lib/salon";
import { authMutation, authQuery } from "./_lib/wrappers";

/**
 * mesas-y-sesiones S1: salon sectors and tables. Staff with `tables.open` reads them;
 * only `settings.manage` configures them (L4). Every change is audited.
 */

export const sectores = authQuery({
  args: {},
  permission: "tables.open",
  handler: async (ctx) => {
    const todos = await ctx.db.query("salonSectors").collect();
    return todos
      .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"))
      .map((s) => ({ _id: s._id, nombre: s.nombre, activo: s.activo }));
  },
});

export const crearSector = authMutation({
  args: { nombre: v.string() },
  permission: "settings.manage",
  handler: async (ctx, args) => {
    const { nombre, nombreClave } = nombreSector(args.nombre);
    const existente = await ctx.db
      .query("salonSectors")
      .withIndex("by_nombre_clave", (q) => q.eq("nombreClave", nombreClave))
      .first();
    if (existente !== null) throw accessError("CONFLICT", SALON_MSG.sectorRepetido);
    const doc = { nombre, nombreClave, activo: true };
    const id = await ctx.db.insert("salonSectors", doc);
    await audit(ctx, { accion: "salonSectors.configure", entidad: "salonSectors", id, antes: null, despues: doc });
    return { id };
  },
});

export const actualizarSector = authMutation({
  args: { sectorId: v.id("salonSectors"), nombre: v.optional(v.string()), activo: v.optional(v.boolean()) },
  permission: "settings.manage",
  handler: async (ctx, args) => {
    const antes = await ctx.db.get(args.sectorId);
    if (antes === null) throw accessError("NOT_FOUND");
    const cambios: { nombre?: string; nombreClave?: string; activo?: boolean } = {};
    if (args.nombre !== undefined) {
      const { nombre, nombreClave } = nombreSector(args.nombre);
      const otro = await ctx.db
        .query("salonSectors")
        .withIndex("by_nombre_clave", (q) => q.eq("nombreClave", nombreClave))
        .first();
      if (otro !== null && otro._id !== antes._id) throw accessError("CONFLICT", SALON_MSG.sectorRepetido);
      cambios.nombre = nombre;
      cambios.nombreClave = nombreClave;
    }
    if (args.activo !== undefined) cambios.activo = args.activo;
    await ctx.db.patch(antes._id, cambios);
    await audit(ctx, {
      accion: "salonSectors.configure",
      entidad: "salonSectors",
      id: antes._id,
      antes,
      despues: { ...antes, ...cambios },
    });
    return null;
  },
});

export const mesas = authQuery({
  args: {},
  permission: "tables.open",
  handler: async (ctx) => {
    const sectores = new Map((await ctx.db.query("salonSectors").collect()).map((s) => [s._id, s.nombre]));
    const todas = await ctx.db.query("tables").withIndex("by_numero").collect();
    const ahora = Date.now();
    return Promise.all(
      todas.map(async (m) => {
        const s = await sesionAbierta(ctx.db, m._id);
        const sesion =
          s === null
            ? null
            : {
                _id: s._id,
                comensales: s.comensales,
                abiertaEn: s.abiertaEn,
                dispositivos: (await accesosDe(ctx.db, s._id)).filter((a) => a.estado === "activo").length,
                pendientes: (await pendientesDe(ctx.db, s._id, ahora)).length,
                // comandas-mozo S6 RF2: ready items waiting for the waiter.
                listos: await listosDeSesion(ctx.db, s._id),
                // llamar-mozo S8: active waiter calls: count and motivos for the card's "Voy".
                ...(await resumenLlamados(ctx.db, s._id)),
                // reservas S6: the linked reservation (never the phone) and whether the link can still be removed.
                ...(await reservaDeMesa(ctx.db, s)),
              };
        return {
          _id: m._id,
          numero: m.numero,
          sectorId: m.sectorId ?? null,
          sector: m.sectorId === undefined ? null : (sectores.get(m.sectorId) ?? null),
          qrId: m.qrId,
          activa: m.activa,
          estado: (sesion === null ? "libre" : "ocupada") as "libre" | "ocupada",
          sesion,
        };
      }),
    );
  },
});

export const crearMesas = authMutation({
  args: { numeros: v.array(v.number()), sectorId: v.optional(v.id("salonSectors")) },
  permission: "settings.manage",
  handler: async (ctx, args) => {
    if (args.numeros.length === 0) throw accessError("INVALID_INPUT", SALON_MSG.sinMesas);
    if (args.numeros.length > 200) throw accessError("INVALID_INPUT");
    for (const n of args.numeros) validarNumero(n);
    await sectorAsignable(ctx.db, args.sectorId);
    const vistos = new Set<number>();
    for (const n of args.numeros) {
      if (vistos.has(n) || (await mesaPorNumero(ctx.db, n)) !== null) {
        throw accessError("CONFLICT", SALON_MSG.mesaRepetida(n));
      }
      vistos.add(n);
    }
    const ids = [];
    for (const numero of args.numeros) {
      const doc = { numero, sectorId: args.sectorId, qrId: nuevoQrId(), activa: true };
      const id = await ctx.db.insert("tables", doc);
      await audit(ctx, { accion: "tables.configure", entidad: "tables", id, antes: null, despues: doc });
      ids.push(id);
    }
    return { ids };
  },
});

export const actualizarMesa = authMutation({
  args: { mesaId: v.id("tables"), numero: v.number(), sectorId: v.union(v.id("salonSectors"), v.null()) },
  permission: "settings.manage",
  handler: async (ctx, args) => {
    const antes = await ctx.db.get(args.mesaId);
    if (antes === null) throw accessError("NOT_FOUND");
    validarNumero(args.numero);
    const sectorId = args.sectorId ?? undefined;
    if (sectorId !== antes.sectorId) await sectorAsignable(ctx.db, sectorId);
    const otra = await mesaPorNumero(ctx.db, args.numero);
    if (otra !== null && otra._id !== antes._id) throw accessError("CONFLICT", SALON_MSG.mesaRepetida(args.numero));
    await ctx.db.patch(antes._id, { numero: args.numero, sectorId });
    await audit(ctx, {
      accion: "tables.configure",
      entidad: "tables",
      id: antes._id,
      antes,
      despues: { ...antes, numero: args.numero, sectorId },
    });
    return null;
  },
});

export const setMesaActiva = authMutation({
  args: { mesaId: v.id("tables"), activa: v.boolean() },
  permission: "settings.manage",
  handler: async (ctx, args) => {
    const antes = await ctx.db.get(args.mesaId);
    if (antes === null) throw accessError("NOT_FOUND");
    if (!args.activa && (await sesionAbierta(ctx.db, antes._id)) !== null) {
      throw accessError("CONFLICT", MESAS_MSG.abierta);
    }
    await ctx.db.patch(antes._id, { activa: args.activa });
    await audit(ctx, {
      accion: "tables.configure",
      entidad: "tables",
      id: antes._id,
      antes,
      despues: { ...antes, activa: args.activa },
    });
    return null;
  },
});
