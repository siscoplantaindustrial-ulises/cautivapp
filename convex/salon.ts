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
  sectorPorNombreClave,
  viva,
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
      .filter((s) => s.eliminada !== true)
      .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"))
      .map((s) => ({ _id: s._id, nombre: s.nombre, activo: s.activo }));
  },
});

export const crearSector = authMutation({
  args: { nombre: v.string() },
  permission: "settings.manage",
  handler: async (ctx, args) => {
    const { nombre, nombreClave } = nombreSector(args.nombre);
    const existente = await sectorPorNombreClave(ctx.db, nombreClave);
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
    const antes = viva(await ctx.db.get(args.sectorId));
    const cambios: { nombre?: string; nombreClave?: string; activo?: boolean } = {};
    if (args.nombre !== undefined) {
      const { nombre, nombreClave } = nombreSector(args.nombre);
      const otro = await sectorPorNombreClave(ctx.db, nombreClave);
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

/**
 * eliminar-entidades S5/S6: soft delete. A sector that a live table still uses is CONFLICT (nothing changes); deleting
 * twice is NOT_FOUND. Writes `salonSectors.delete` with the sector as it was in `antes`.
 */
export const eliminarSector = authMutation({
  args: { sectorId: v.id("salonSectors") },
  permission: "settings.manage",
  handler: async (ctx, args) => {
    const antes = viva(await ctx.db.get(args.sectorId));
    const mesas = await ctx.db.query("tables").collect();
    if (mesas.some((m) => m.eliminada !== true && m.sectorId === antes._id)) {
      throw accessError("CONFLICT", SALON_MSG.sectorConMesas);
    }
    await ctx.db.patch(antes._id, { eliminada: true, eliminadaEn: Date.now(), eliminadaPor: ctx.user._id });
    await audit(ctx, { accion: "salonSectors.delete", entidad: "salonSectors", id: antes._id, antes, despues: null });
    return null;
  },
});

export const mesas = authQuery({
  args: {},
  permission: "tables.open",
  handler: async (ctx) => {
    const sectores = new Map((await ctx.db.query("salonSectors").collect()).filter((s) => s.eliminada !== true).map((s) => [s._id, s.nombre]));
    const todas = (await ctx.db.query("tables").withIndex("by_numero").collect()).filter((m) => m.eliminada !== true);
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
                referencia: s.referencia ?? null,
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
    const antes = viva(await ctx.db.get(args.mesaId));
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
    const antes = viva(await ctx.db.get(args.mesaId));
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

/**
 * eliminar-entidades S5/S6: soft delete, with the same open-session guard as deactivating. Its llamador remotes and their
 * buttons are deleted with it; sessions and calls keep pointing at the row. Writes `tables.delete` (and one
 * `waiterRemotes.configure` per remote). Deleting twice is NOT_FOUND.
 */
export const eliminarMesa = authMutation({
  args: { mesaId: v.id("tables") },
  permission: "settings.manage",
  handler: async (ctx, args) => {
    const antes = viva(await ctx.db.get(args.mesaId));
    if ((await sesionAbierta(ctx.db, antes._id)) !== null) throw accessError("CONFLICT", MESAS_MSG.abierta);
    const remotos = await ctx.db.query("waiterRemotes").withIndex("by_table", (q) => q.eq("tableId", antes._id)).collect();
    for (const remoto of remotos) {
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
    }
    await ctx.db.patch(antes._id, { eliminada: true, eliminadaEn: Date.now(), eliminadaPor: ctx.user._id });
    await audit(ctx, { accion: "tables.delete", entidad: "tables", id: antes._id, antes, despues: null });
    return null;
  },
});
