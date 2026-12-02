import { v } from "convex/values";
import { accessError } from "./_lib/errors";
import { aplicarOrden, assertCategoriaSinPromo, getOrNotFound, sobrescribio, validNombre } from "./_lib/carta";
import { authMutation, authQuery } from "./_lib/wrappers";

/** Categories of the carta (S2, S12, S13, S14). Edit = `products.write`. */

export const listar = authQuery({
  args: {},
  permission: "products.read",
  handler: async (ctx) => ctx.db.query("categories").withIndex("by_orden").collect(),
});

export const crear = authMutation({
  args: { nombre: v.string() },
  permission: "products.write",
  handler: async (ctx, args) => {
    const nombre = validNombre(args.nombre);
    const last = await ctx.db.query("categories").withIndex("by_orden").order("desc").first();
    const id = await ctx.db.insert("categories", { nombre, orden: (last?.orden ?? 0) + 1, activa: true, version: 1 });
    return { id };
  },
});

/** S14: `versionVista` is the version the client saw; a stale one still wins and says so. */
export const actualizar = authMutation({
  args: { categoryId: v.id("categories"), versionVista: v.number(), nombre: v.string() },
  permission: "products.write",
  handler: async (ctx, args) => {
    const category = await getOrNotFound(ctx, args.categoryId);
    const nombre = validNombre(args.nombre);
    const version = category.version + 1;
    await ctx.db.patch(category._id, { nombre, version });
    return { sobrescribio: sobrescribio(category, args.versionVista), version };
  },
});

/** `ids` are all the categories, in the new order. */
export const reordenar = authMutation({
  args: { ids: v.array(v.id("categories")) },
  permission: "products.write",
  handler: async (ctx, { ids }) => {
    await aplicarOrden(ctx, await ctx.db.query("categories").collect(), ids);
    return null;
  },
});

export const setActiva = authMutation({
  args: { categoryId: v.id("categories"), activa: v.boolean() },
  permission: "products.write",
  handler: async (ctx, { categoryId, activa }) => {
    await getOrNotFound(ctx, categoryId);
    await ctx.db.patch(categoryId, { activa });
    return null;
  },
});

/** Only an empty category can be deleted (CONFLICT otherwise). */
export const eliminar = authMutation({
  args: { categoryId: v.id("categories") },
  permission: "products.write",
  handler: async (ctx, { categoryId }) => {
    await getOrNotFound(ctx, categoryId);
    const anyProduct = await ctx.db
      .query("products")
      .withIndex("by_category_orden", (q) => q.eq("categoryId", categoryId))
      .first();
    if (anyProduct !== null) throw accessError("CONFLICT");
    await assertCategoriaSinPromo(ctx, categoryId);
    await ctx.db.delete(categoryId);
    return null;
  },
});
