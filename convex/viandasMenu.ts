import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import { audit } from "./_lib/audit";
import { DEFAULT_CONFIGURACION, getConfiguracion } from "./_lib/configuracion";
import { accessError } from "./_lib/errors";
import {
  MENSAJES_VIANDAS,
  type PlatoInput,
  claveNombrePlato,
  fechaDelBar,
  fechaMasDias,
  fechaValida,
  getViandas,
  prepararPlato,
  validarConfigViandas,
} from "./_lib/viandas";
import { authMutation, authQuery } from "./_lib/wrappers";

/**
 * Panel: the viandas menu per day and the single pickup franja and cierre (docs/features/viandas.md
 * S2, RF1, S11; L20, L21). Reading needs `products.read`, loading platos `products.write`, the
 * franja and cierre `settings.manage` (§7). Past days are read-only.
 */

const platoArgs = {
  nombre: v.string(),
  descripcion: v.optional(v.string()),
  precio: v.number(),
  cupo: v.number(),
  guarniciones: v.array(v.string()),
};

const menuDe = (ctx: QueryCtx, fecha: string) =>
  ctx.db
    .query("viandaMenus")
    .withIndex("by_fecha", (q) => q.eq("fecha", fecha))
    .unique();

const platosDe = async (ctx: QueryCtx, menuId: Id<"viandaMenus">) =>
  (await ctx.db
    .query("viandaPlatos")
    .withIndex("by_menu", (q) => q.eq("menuId", menuId))
    .collect()).sort((a, b) => a.orden - b.orden);

function exigirFecha(fecha: string) {
  if (!fechaValida(fecha)) throw accessError("INVALID_INPUT", MENSAJES_VIANDAS.fechaInvalida);
}

/** Rejects a malformed day or one before the bar's today. */
async function exigirEditable(ctx: QueryCtx, fecha: string) {
  exigirFecha(fecha);
  const { zonaHoraria } = await getConfiguracion(ctx);
  if (fecha < fechaDelBar(Date.now(), zonaHoraria)) throw accessError("INVALID_INPUT", MENSAJES_VIANDAS.diaPasado);
}

function exigirPlato(input: PlatoInput) {
  const r = prepararPlato(input);
  if ("error" in r) throw accessError("INVALID_INPUT", r.error);
  return r.plato;
}

const vistaPlato = (p: Doc<"viandaPlatos">) => ({
  _id: p._id,
  nombre: p.nombre,
  ...(p.descripcion === undefined ? {} : { descripcion: p.descripcion }),
  precio: p.precio,
  cupo: p.cupo,
  reservados: p.reservados,
  guarniciones: p.guarniciones,
  orden: p.orden,
});

/** Seven days from `desde`: each day's platos in order. */
export const semana = authQuery({
  args: { desde: v.string() },
  permission: "products.read",
  handler: async (ctx, { desde }) => {
    exigirFecha(desde);
    return Promise.all(
      Array.from({ length: 7 }, async (_, i) => {
        const fecha = fechaMasDias(desde, i);
        const menu = await menuDe(ctx, fecha);
        if (menu === null) return { fecha, platos: [] };
        return { fecha, platos: (await platosDe(ctx, menu._id)).map(vistaPlato) };
      }),
    );
  },
});

/** L21: the single franja de retiro and hora de cierre (the defaults until configured). */
export const configuracion = authQuery({
  args: {},
  permission: "products.read",
  handler: (ctx) => getViandas(ctx),
});

/** L20 L21: saves the single franja and cierre, keeping the rest of the settings row. */
export const guardarConfiguracion = authMutation({
  args: { cierre: v.string(), retiro: v.object({ desde: v.string(), hasta: v.string() }) },
  permission: "settings.manage",
  handler: async (ctx, args) => {
    const viandas = { cierre: args.cierre, retiro: { desde: args.retiro.desde, hasta: args.retiro.hasta } };
    const error = validarConfigViandas(viandas);
    if (error !== null) throw accessError("INVALID_INPUT", error);
    const antes = await getViandas(ctx);
    const row = await ctx.db.query("configuracion").first();
    let id;
    if (row === null) id = await ctx.db.insert("configuracion", { ...DEFAULT_CONFIGURACION, viandas });
    else {
      await ctx.db.patch(row._id, { viandas });
      id = row._id;
    }
    await audit(ctx, { accion: "configuracion.viandas", entidad: "configuracion", id, antes, despues: viandas });
    return null;
  },
});

/** A plato name already used by another plato of the day (case- and whitespace-insensitive). */
function exigirNombreLibre(platos: Doc<"viandaPlatos">[], nombre: string, excluir?: Id<"viandaPlatos">) {
  const clave = claveNombrePlato(nombre);
  if (platos.some((p) => p._id !== excluir && claveNombrePlato(p.nombre) === clave)) {
    throw accessError("CONFLICT", MENSAJES_VIANDAS.platoRepetido);
  }
}

export const agregarPlato = authMutation({
  args: { fecha: v.string(), ...platoArgs },
  permission: "products.write",
  handler: async (ctx, { fecha, ...input }) => {
    await exigirEditable(ctx, fecha);
    const plato = exigirPlato(input);
    const existente = await menuDe(ctx, fecha);
    const platos = existente === null ? [] : await platosDe(ctx, existente._id);
    exigirNombreLibre(platos, plato.nombre);
    const menuId = existente?._id ?? (await ctx.db.insert("viandaMenus", { fecha }));
    const orden = platos.length === 0 ? 0 : platos[platos.length - 1].orden + 1;
    return ctx.db.insert("viandaPlatos", { menuId, ...plato, reservados: 0, orden });
  },
});

/** The plato and its day, rejecting a missing plato or a past day. */
async function platoEditable(ctx: QueryCtx, platoId: Id<"viandaPlatos">) {
  const plato = await ctx.db.get(platoId);
  const menu = plato === null ? null : await ctx.db.get(plato.menuId);
  if (plato === null || menu === null) throw accessError("NOT_FOUND");
  await exigirEditable(ctx, menu.fecha);
  return plato;
}

/**
 * Replaces the plato. Orders keep their own snapshot of plato, guarnición and price
 * (S10, R7), so editing never changes them; the cupo cannot drop below `reservados`.
 */
export const editarPlato = authMutation({
  args: { platoId: v.id("viandaPlatos"), ...platoArgs },
  permission: "products.write",
  handler: async (ctx, { platoId, ...input }) => {
    const actual = await platoEditable(ctx, platoId);
    const plato = exigirPlato(input);
    if (plato.cupo < actual.reservados) throw accessError("INVALID_INPUT", MENSAJES_VIANDAS.cupoMenorAPedidos(actual.reservados));
    exigirNombreLibre(await platosDe(ctx, actual.menuId), plato.nombre, platoId);
    await ctx.db.replace(platoId, { menuId: actual.menuId, ...plato, reservados: actual.reservados, orden: actual.orden });
    if (plato.precio !== actual.precio) {
      await audit(ctx, {
        accion: "viandas.priceChange",
        entidad: "viandaPlatos",
        id: platoId,
        antes: { nombre: actual.nombre, precio: actual.precio },
        despues: { nombre: plato.nombre, precio: plato.precio },
      });
    }
    return null;
  },
});

/** Removes a plato nobody ordered. */
export const quitarPlato = authMutation({
  args: { platoId: v.id("viandaPlatos") },
  permission: "products.write",
  handler: async (ctx, { platoId }) => {
    const plato = await platoEditable(ctx, platoId);
    if (plato.reservados > 0) throw accessError("CONFLICT", MENSAJES_VIANDAS.platoConPedidos);
    await ctx.db.delete(platoId);
    return null;
  },
});

/** RF1: copies a day's platos (with no orders taken) into a day without platos. */
export const copiarDia = authMutation({
  args: { desde: v.string(), hacia: v.string() },
  permission: "products.write",
  handler: async (ctx, { desde, hacia }) => {
    exigirFecha(desde);
    await exigirEditable(ctx, hacia);
    const origen = await menuDe(ctx, desde);
    const platos = origen === null ? [] : await platosDe(ctx, origen._id);
    if (origen === null || platos.length === 0) throw accessError("CONFLICT", MENSAJES_VIANDAS.origenVacio);
    const destino = await menuDe(ctx, hacia);
    if (destino !== null && (await platosDe(ctx, destino._id)).length > 0) {
      throw accessError("CONFLICT", MENSAJES_VIANDAS.destinoConMenu);
    }
    const menuId = destino?._id ?? (await ctx.db.insert("viandaMenus", { fecha: hacia }));
    for (const p of platos) {
      await ctx.db.insert("viandaPlatos", {
        menuId,
        nombre: p.nombre,
        ...(p.descripcion === undefined ? {} : { descripcion: p.descripcion }),
        precio: p.precio,
        cupo: p.cupo,
        reservados: 0,
        guarniciones: p.guarniciones,
        orden: p.orden,
      });
    }
    return null;
  },
});
