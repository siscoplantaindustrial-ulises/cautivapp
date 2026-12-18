import { v } from "convex/values";
import { audit } from "./_lib/audit";
import { accessError } from "./_lib/errors";
import { aplicarOrden, assertCategoriaSinPromo, getOrNotFound, sobrescribio, validNombre, vivas } from "./_lib/carta";
import { authMutation, authQuery } from "./_lib/wrappers";

/** Categories of the carta (S2, S12, S13, S14). Edit = `products.write`. */

export const listar = authQuery({
  args: {},
  permission: "products.read",
  handler: async (ctx) => vivas(await ctx.db.query("categories").withIndex("by_orden").collect()),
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
    await aplicarOrden(ctx, vivas(await ctx.db.query("categories").collect()), ids);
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

/**
 * eliminar-entidades S5/S6: a category with a live product is not deleted (CONFLICT). One with no products at all is
 * hard-deleted; one that only holds soft-deleted products is soft-deleted (they still point at it). Writes
 * `categories.delete`; deleting twice is NOT_FOUND.
 */
export const eliminar = authMutation({
  args: { categoryId: v.id("categories") },
  permission: "products.write",
  handler: async (ctx, { categoryId }) => {
    const category = await getOrNotFound(ctx, categoryId);
    const products = await ctx.db
      .query("products")
      .withIndex("by_category_orden", (q) => q.eq("categoryId", categoryId))
      .collect();
    if (vivas(products).length > 0) throw accessError("CONFLICT");
    await assertCategoriaSinPromo(ctx, categoryId);
    await audit(ctx, { accion: "categories.delete", entidad: "categories", id: categoryId, antes: category, despues: null });
    if (products.length === 0) await ctx.db.delete(categoryId);
    else await ctx.db.patch(categoryId, { eliminada: true, eliminadaEn: Date.now(), eliminadaPor: ctx.user._id });
    return null;
  },
});
