import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import { accessError } from "./_lib/errors";
import { calcularPrecio } from "./_lib/precio";
import { estaDisponible } from "./_lib/tiempo";
import { publicQuery } from "./_lib/wrappers";

/**
 * Public carta (carta-publica): read without an account (RF1), live through Convex
 * subscriptions (RF2). Only public fields leave the server: no sectors, stock control,
 * versions or internal ids other than the ones the diner needs to choose.
 */

/** R1: a product is public when it and its category are active. */
async function productoPublico(ctx: QueryCtx, productId: Id<"products">): Promise<Doc<"products"> | null> {
  const product = await ctx.db.get(productId);
  if (product === null || !product.activo || product.eliminada === true) return null;
  const category = await ctx.db.get(product.categoryId);
  return category !== null && category.activa && category.eliminada !== true ? product : null;
}

async function gruposDe(ctx: QueryCtx, productId: Id<"products">) {
  const groups = await ctx.db
    .query("modifierGroups")
    .withIndex("by_product", (q) => q.eq("productId", productId))
    .collect();
  return Promise.all(
    groups.map(async (group) => ({
      group,
      opciones: await ctx.db
        .query("modifierOptions")
        .withIndex("by_group", (q) => q.eq("groupId", group._id))
        .collect(),
    })),
  );
}

/** A product's groups with their active options, as the diner and the waiter choose them. */
export async function gruposParaElegir(ctx: QueryCtx, productId: Id<"products">) {
  return (await gruposDe(ctx, productId)).map(({ group, opciones }) => ({
    _id: group._id,
    nombre: group.nombre,
    obligatorio: group.obligatorio,
    minimo: group.minimo,
    maximo: group.maximo,
    opciones: opciones
      .filter((o) => o.activa)
      .map((o) => ({ _id: o._id, nombre: o.nombre, precioAdicional: o.precioAdicional })),
  }));
}

async function tarjeta(ctx: QueryCtx, p: Doc<"products">, now: number) {
  const tieneVariantes =
    (await ctx.db
      .query("modifierGroups")
      .withIndex("by_product", (q) => q.eq("productId", p._id))
      .first()) !== null;
  return {
    _id: p._id,
    nombre: p.nombre,
    descripcion: p.descripcion ?? null,
    precio: p.precio,
    ...(p.mediaPorcion === true ? { mediaPorcion: true } : {}),
    etiquetas: p.etiquetas,
    // R2: no photo means null, never a placeholder.
    fotoUrl: p.fotoId === undefined ? null : await ctx.storage.getUrl(p.fotoId),
    disponible: estaDisponible(p, now),
    tieneVariantes,
  };
}

/** S2/R1: active categories in order, each with its active products; empty ones are left out. */
export const carta = publicQuery({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const out = [];
    for (const category of await ctx.db.query("categories").withIndex("by_orden").collect()) {
      if (!category.activa || category.eliminada === true) continue;
      const products = (
        await ctx.db
          .query("products")
          .withIndex("by_category_orden", (q) => q.eq("categoryId", category._id))
          .collect()
      ).filter((p) => p.activo && p.eliminada !== true);
      if (products.length === 0) continue;
      out.push({
        _id: category._id,
        nombre: category.nombre,
        productos: await Promise.all(products.map((p) => tarjeta(ctx, p, now))),
      });
    }
    return out;
  },
});

/**
 * S3: one public product with its groups and active options; null when it is not public.
 * The id comes from the URL, so a malformed or foreign id also reads as null.
 */
export const plato = publicQuery({
  args: { productId: v.string() },
  handler: async (ctx, args) => {
    const productId = ctx.db.normalizeId("products", args.productId);
    if (productId === null) return null;
    const product = await productoPublico(ctx, productId);
    if (product === null) return null;
    return {
      ...(await tarjeta(ctx, product, Date.now())),
      grupos: await gruposParaElegir(ctx, productId),
    };
  },
});

/** R3: final price of a selection, computed with the shared price rule. */
export const precio = publicQuery({
  args: { productId: v.id("products"), opciones: v.array(v.id("modifierOptions")) },
  handler: async (ctx, { productId, opciones }) => {
    const product = await productoPublico(ctx, productId);
    if (product === null) throw accessError("NOT_FOUND");
    const grupos = await gruposDe(ctx, productId);
    return calcularPrecio(
      product.precio,
      grupos.map(({ group, opciones: options }) => ({
        _id: group._id,
        obligatorio: group.obligatorio,
        minimo: group.minimo,
        maximo: group.maximo,
        opciones: options.map((o) => ({ _id: o._id, precioAdicional: o.precioAdicional, activa: o.activa })),
      })),
      opciones,
    );
  },
});
