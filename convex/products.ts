import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { audit } from "./_lib/audit";
import {
  aplicarOrden,
  assertConSector,
  assertProductoSinPromo,
  getOrNotFound,
  ordenAlFinalDeCategoria,
  sobrescribio,
  validDescripcion,
  validEtiquetas,
  validModelo3d,
  validNombre,
  validPrecioProducto,
  validSectores,
  vivas,
} from "./_lib/carta";
import { SIN_VENCIMIENTO, estaDisponible } from "./_lib/tiempo";
import { productoTieneVentas } from "./_lib/ventas";
import { authMutation, authQuery } from "./_lib/wrappers";

/** Products of the carta (S2, S3, S5, S8–S10, S12–S14). Edit = `products.write`. */

/** Admin listing: every product (active or not), with its availability and photo URL. */
export const listar = authQuery({
  args: { categoryId: v.optional(v.id("categories")) },
  permission: "products.read",
  handler: async (ctx, { categoryId }) => {
    let products: Doc<"products">[];
    if (categoryId !== undefined) {
      products = await ctx.db
        .query("products")
        .withIndex("by_category_orden", (q) => q.eq("categoryId", categoryId))
        .collect();
    } else {
      products = [];
      for (const category of vivas(await ctx.db.query("categories").withIndex("by_orden").collect())) {
        products.push(
          ...(await ctx.db
            .query("products")
            .withIndex("by_category_orden", (q) => q.eq("categoryId", category._id))
            .collect()),
        );
      }
    }
    const now = Date.now();
    return Promise.all(
      vivas(products).map(async (p) => ({
        ...p,
        agotadoHasta: p.agotadoHasta ?? null,
        hastaNuevoAviso: p.agotadoHasta === SIN_VENCIMIENTO,
        disponible: estaDisponible(p, now),
        fotoUrl: p.fotoId === undefined ? null : await ctx.storage.getUrl(p.fotoId),
      })),
    );
  },
});

export const crear = authMutation({
  args: {
    categoryId: v.id("categories"),
    nombre: v.string(),
    descripcion: v.optional(v.string()),
    precio: v.number(),
    etiquetas: v.array(v.string()),
    sectores: v.array(v.id("productionSectors")),
    modelo3dId: v.optional(v.string()),
    mediaPorcion: v.optional(v.boolean()),
  },
  permission: "products.write",
  handler: async (ctx, args) => {
    await getOrNotFound(ctx, args.categoryId);
    assertConSector(args.sectores);
    const id = await ctx.db.insert("products", {
      categoryId: args.categoryId,
      nombre: validNombre(args.nombre),
      descripcion: args.descripcion === undefined ? undefined : validDescripcion(args.descripcion),
      precio: validPrecioProducto(args.precio),
      etiquetas: validEtiquetas(args.etiquetas),
      sectores: await validSectores(ctx, args.sectores),
      modelo3dId: args.modelo3dId === undefined ? undefined : validModelo3d(args.modelo3dId),
      controlaStock: false,
      mediaPorcion: args.mediaPorcion,
      activo: true,
      orden: await ordenAlFinalDeCategoria(ctx, args.categoryId),
      version: 1,
    });
    return { id };
  },
});

/**
 * Partial edit: only the given fields change. S14: `versionVista` is the version the
 * client saw. S9: a changed price writes one audit row in the same transaction.
 * Availability (`agotadoHasta`) is never touched here.
 */
export const actualizar = authMutation({
  args: {
    productId: v.id("products"),
    versionVista: v.number(),
    categoryId: v.optional(v.id("categories")),
    nombre: v.optional(v.string()),
    descripcion: v.optional(v.string()),
    precio: v.optional(v.number()),
    etiquetas: v.optional(v.array(v.string())),
    sectores: v.optional(v.array(v.id("productionSectors"))),
    modelo3dId: v.optional(v.string()),
    mediaPorcion: v.optional(v.boolean()),
  },
  permission: "products.write",
  handler: async (ctx, args) => {
    const product = await getOrNotFound(ctx, args.productId);
    const version = product.version + 1;
    const patch: Partial<Doc<"products">> = { version };
    if (args.nombre !== undefined) patch.nombre = validNombre(args.nombre);
    if (args.descripcion !== undefined) patch.descripcion = validDescripcion(args.descripcion);
    if (args.precio !== undefined) patch.precio = validPrecioProducto(args.precio);
    if (args.etiquetas !== undefined) patch.etiquetas = validEtiquetas(args.etiquetas);
    if (args.mediaPorcion !== undefined) patch.mediaPorcion = args.mediaPorcion;
    // S11: an edit never leaves a product without sector, but a legacy sectorless one may keep saving.
    if (args.sectores !== undefined && product.sectores.length > 0) assertConSector(args.sectores);
    if (args.sectores !== undefined) patch.sectores = await validSectores(ctx, args.sectores);
    if (args.modelo3dId !== undefined) patch.modelo3dId = validModelo3d(args.modelo3dId);
    if (args.categoryId !== undefined && args.categoryId !== product.categoryId) {
      await getOrNotFound(ctx, args.categoryId);
      patch.categoryId = args.categoryId;
      patch.orden = await ordenAlFinalDeCategoria(ctx, args.categoryId);
    }
    await ctx.db.patch(product._id, patch);
    if (patch.precio !== undefined && patch.precio !== product.precio) {
      await audit(ctx, {
        accion: "products.priceChange",
        entidad: "products",
        id: product._id,
        antes: { precio: product.precio },
        despues: { precio: patch.precio },
      });
    }
    return { sobrescribio: sobrescribio(product, args.versionVista), version };
  },
});

/** `ids` are all the products of the category, in the new order. */
export const reordenar = authMutation({
  args: { categoryId: v.id("categories"), ids: v.array(v.id("products")) },
  permission: "products.write",
  handler: async (ctx, { categoryId, ids }) => {
    await getOrNotFound(ctx, categoryId);
    const current = await ctx.db
      .query("products")
      .withIndex("by_category_orden", (q) => q.eq("categoryId", categoryId))
      .collect();
    await aplicarOrden(ctx, vivas(current), ids);
    return null;
  },
});

/** S5: `activo` ↔ `inactivo`. */
export const setActivo = authMutation({
  args: { productId: v.id("products"), activo: v.boolean() },
  permission: "products.write",
  handler: async (ctx, { productId, activo }) => {
    await getOrNotFound(ctx, productId);
    await ctx.db.patch(productId, { activo });
    return null;
  },
});

/**
 * S10/R4 (eliminar-entidades S5/S6): a product a live promo covers is not deleted (CONFLICT). One with sales is
 * soft-deleted: the row, its groups, options and photo stay so past orders keep rendering. Otherwise it goes with
 * its groups, options and photo. Both write `products.delete` (the row as it was in `antes`); deleting twice is NOT_FOUND.
 */
export const eliminar = authMutation({
  args: { productId: v.id("products") },
  permission: "products.write",
  handler: async (ctx, { productId }) => {
    const product = await getOrNotFound(ctx, productId);
    await assertProductoSinPromo(ctx, productId);
    await audit(ctx, { accion: "products.delete", entidad: "products", id: productId, antes: product, despues: null });
    if (await productoTieneVentas(ctx, productId)) {
      await ctx.db.patch(productId, { eliminada: true, eliminadaEn: Date.now(), eliminadaPor: ctx.user._id });
      return null;
    }
    const groups = await ctx.db
      .query("modifierGroups")
      .withIndex("by_product", (q) => q.eq("productId", productId))
      .collect();
    for (const group of groups) {
      const options = await ctx.db
        .query("modifierOptions")
        .withIndex("by_group", (q) => q.eq("groupId", group._id))
        .collect();
      for (const option of options) await ctx.db.delete(option._id);
      await ctx.db.delete(group._id);
    }
    if (product.fotoId !== undefined && (await ctx.db.system.get(product.fotoId)) !== null) {
      await ctx.storage.delete(product.fotoId);
    }
    await ctx.db.delete(productId);
    return null;
  },
});
