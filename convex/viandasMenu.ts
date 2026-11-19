import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { getConfiguracion } from "./_lib/configuracion";
import { accessError } from "./_lib/errors";
import {
  CIERRE_DEFAULT,
  MENSAJES_VIANDAS,
  type PlatoInput,
  fechaDelBar,
  fechaMasDias,
  fechaValida,
  ordenarFranjas,
  prepararPlato,
  validarDia,
} from "./_lib/viandas";
import { authMutation, authQuery } from "./_lib/wrappers";

/**
 * Panel: the viandas menu per day (docs/features/viandas.md S2, RF1, S11). Reading needs
 * `products.read`, loading menus `products.write` (§7). Past days are read-only.
 */

const franjaArg = v.object({ desde: v.string(), hasta: v.string() });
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

/** Seven days from `desde`: each day's horario (or null) and platos in order. */
export const semana = authQuery({
  args: { desde: v.string() },
  permission: "products.read",
  handler: async (ctx, { desde }) => {
    exigirFecha(desde);
    return Promise.all(
      Array.from({ length: 7 }, async (_, i) => {
        const fecha = fechaMasDias(desde, i);
        const menu = await menuDe(ctx, fecha);
        if (menu === null) return { fecha, menu: null, platos: [] };
        return { fecha, menu: { cierre: menu.cierre, franjas: menu.franjas }, platos: (await platosDe(ctx, menu._id)).map(vistaPlato) };
      }),
    );
  },
});

async function guardarHorario(ctx: MutationCtx, fecha: string, cierre: string, franjas: { desde: string; hasta: string }[]) {
  const dia = { cierre, franjas: franjas.map(({ desde, hasta }) => ({ desde, hasta })) };
  const error = validarDia(dia);
  if (error !== null) throw accessError("INVALID_INPUT", error);
  const valor = { cierre: dia.cierre, franjas: ordenarFranjas(dia.franjas) };
  const menu = await menuDe(ctx, fecha);
  if (menu === null) return ctx.db.insert("viandaMenus", { fecha, ...valor });
  await ctx.db.patch(menu._id, valor);
  return menu._id;
}

/** Creates or edits the day's cierre (11:00 by default) and pickup franjas. */
export const guardarDia = authMutation({
  args: { fecha: v.string(), cierre: v.optional(v.string()), franjas: v.array(franjaArg) },
  permission: "products.write",
  handler: async (ctx, { fecha, cierre, franjas }) => {
    await exigirEditable(ctx, fecha);
    await guardarHorario(ctx, fecha, cierre ?? CIERRE_DEFAULT, franjas);
    return null;
  },
});

export const agregarPlato = authMutation({
  args: { fecha: v.string(), ...platoArgs },
  permission: "products.write",
  handler: async (ctx, { fecha, ...input }) => {
    await exigirEditable(ctx, fecha);
    const plato = exigirPlato(input);
    const menu = await menuDe(ctx, fecha);
    if (menu === null) throw accessError("CONFLICT", MENSAJES_VIANDAS.sinMenu);
    const platos = await platosDe(ctx, menu._id);
    const orden = platos.length === 0 ? 0 : platos[platos.length - 1].orden + 1;
    return ctx.db.insert("viandaPlatos", { menuId: menu._id, ...plato, reservados: 0, orden });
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
    await ctx.db.replace(platoId, { menuId: actual.menuId, ...plato, reservados: actual.reservados, orden: actual.orden });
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

/** RF1: copies a day's horario and platos (with no orders taken) into a day without platos. */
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
    const menuId = await guardarHorario(ctx, hacia, origen.cierre, origen.franjas);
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
