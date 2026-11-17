import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { audit } from "./_lib/audit";
import { getOrNotFound, sobrescribio, validMinMax, validNombre, validPrecioAdicional } from "./_lib/carta";
import { authMutation, authQuery } from "./_lib/wrappers";

/** Variant groups and their options (S4, S12–S14). Edit = `products.write`. */

export const listarPorProducto = authQuery({
  args: { productId: v.id("products") },
  permission: "products.read",
  handler: async (ctx, { productId }) => {
    await getOrNotFound(ctx, productId);
    const groups = await ctx.db
      .query("modifierGroups")
      .withIndex("by_product", (q) => q.eq("productId", productId))
      .collect();
    return Promise.all(
      groups.map(async (group) => ({
        ...group,
        opciones: await ctx.db
          .query("modifierOptions")
          .withIndex("by_group", (q) => q.eq("groupId", group._id))
          .collect(),
      })),
    );
  },
});

export const crearGrupo = authMutation({
  args: {
    productId: v.id("products"),
    nombre: v.string(),
    obligatorio: v.boolean(),
    minimo: v.number(),
    maximo: v.number(),
  },
  permission: "products.write",
  handler: async (ctx, args) => {
    await getOrNotFound(ctx, args.productId);
    const nombre = validNombre(args.nombre);
    validMinMax(args.minimo, args.maximo);
    const id = await ctx.db.insert("modifierGroups", {
      productId: args.productId,
      nombre,
      obligatorio: args.obligatorio,
      minimo: args.minimo,
      maximo: args.maximo,
      version: 1,
    });
    return { id };
  },
});

/** S12: mínimo ≤ máximo is checked on the merged values. S14: stale `versionVista` wins and says so. */
export const actualizarGrupo = authMutation({
  args: {
    groupId: v.id("modifierGroups"),
    versionVista: v.number(),
    nombre: v.optional(v.string()),
    obligatorio: v.optional(v.boolean()),
    minimo: v.optional(v.number()),
    maximo: v.optional(v.number()),
  },
  permission: "products.write",
  handler: async (ctx, args) => {
    const group = await getOrNotFound(ctx, args.groupId);
    const patch: Partial<Doc<"modifierGroups">> = { version: group.version + 1 };
    if (args.nombre !== undefined) patch.nombre = validNombre(args.nombre);
    if (args.obligatorio !== undefined) patch.obligatorio = args.obligatorio;
    validMinMax(args.minimo ?? group.minimo, args.maximo ?? group.maximo);
    if (args.minimo !== undefined) patch.minimo = args.minimo;
    if (args.maximo !== undefined) patch.maximo = args.maximo;
    await ctx.db.patch(group._id, patch);
    return { sobrescribio: sobrescribio(group, args.versionVista), version: group.version + 1 };
  },
});

export const eliminarGrupo = authMutation({
  args: { groupId: v.id("modifierGroups") },
  permission: "products.write",
  handler: async (ctx, { groupId }) => {
    await getOrNotFound(ctx, groupId);
    const options = await ctx.db
      .query("modifierOptions")
      .withIndex("by_group", (q) => q.eq("groupId", groupId))
      .collect();
    for (const option of options) await ctx.db.delete(option._id);
    await ctx.db.delete(groupId);
    return null;
  },
});

export const crearOpcion = authMutation({
  args: { groupId: v.id("modifierGroups"), nombre: v.string(), precioAdicional: v.number() },
  permission: "products.write",
  handler: async (ctx, args) => {
    await getOrNotFound(ctx, args.groupId);
    const nombre = validNombre(args.nombre);
    const precioAdicional = validPrecioAdicional(args.precioAdicional);
    const id = await ctx.db.insert("modifierOptions", {
      groupId: args.groupId,
      nombre,
      precioAdicional,
      activa: true,
      version: 1,
    });
    return { id };
  },
});

/** S9: a changed surcharge writes one audit row in the same transaction. */
export const actualizarOpcion = authMutation({
  args: {
    optionId: v.id("modifierOptions"),
    versionVista: v.number(),
    nombre: v.optional(v.string()),
    precioAdicional: v.optional(v.number()),
  },
  permission: "products.write",
  handler: async (ctx, args) => {
    const option = await getOrNotFound(ctx, args.optionId);
    const version = option.version + 1;
    const patch: Partial<Doc<"modifierOptions">> = { version };
    if (args.nombre !== undefined) patch.nombre = validNombre(args.nombre);
    if (args.precioAdicional !== undefined) patch.precioAdicional = validPrecioAdicional(args.precioAdicional);
    await ctx.db.patch(option._id, patch);
    if (patch.precioAdicional !== undefined && patch.precioAdicional !== option.precioAdicional) {
      await audit(ctx, {
        accion: "modifierOptions.priceChange",
        entidad: "modifierOptions",
        id: option._id,
        antes: { precioAdicional: option.precioAdicional },
        despues: { precioAdicional: patch.precioAdicional },
      });
    }
    return { sobrescribio: sobrescribio(option, args.versionVista), version };
  },
});

export const setOpcionActiva = authMutation({
  args: { optionId: v.id("modifierOptions"), activa: v.boolean() },
  permission: "products.write",
  handler: async (ctx, { optionId, activa }) => {
    await getOrNotFound(ctx, optionId);
    await ctx.db.patch(optionId, { activa });
    return null;
  },
});

export const eliminarOpcion = authMutation({
  args: { optionId: v.id("modifierOptions") },
  permission: "products.write",
  handler: async (ctx, { optionId }) => {
    await getOrNotFound(ctx, optionId);
    await ctx.db.delete(optionId);
    return null;
  },
});
