import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { DatabaseReader } from "./_generated/server";
import { audit } from "./_lib/audit";
import { calcularAumento, validPorcentaje } from "./_lib/aumento";
import { PRECIO_MAX, getOrNotFound, vivas } from "./_lib/carta";
import { getConfiguracion } from "./_lib/configuracion";
import { accessError } from "./_lib/errors";
import { authMutation, authQuery } from "./_lib/wrappers";

/**
 * Mass increase (S6, S9, R2). Covers the PRODUCT prices (active or not) of one category
 * or of the whole carta; option surcharges are not included. Prices are always computed
 * here from the stored ones: the client only sends the percentage and the scope.
 * The apply also takes the rows the preview showed (`esperado`) and answers CONFLICT if they no longer match.
 * Needs `products.write`, like any price edit.
 */

type Fila = {
  productId: Id<"products">;
  nombre: string;
  categoryId: Id<"categories">;
  precioAntes: number;
  precioDespues: number;
};

async function productosDelAlcance(ctx: { db: DatabaseReader }, categoryId?: Id<"categories">) {
  const categories: Doc<"categories">[] =
    categoryId === undefined
      ? await ctx.db.query("categories").withIndex("by_orden").collect()
      : [await getOrNotFound(ctx, categoryId)];
  const out: Doc<"products">[] = [];
  for (const category of vivas(categories)) {
    out.push(
      ...vivas(
        await ctx.db
          .query("products")
          .withIndex("by_category_orden", (q) => q.eq("categoryId", category._id))
          .collect(),
      ),
    );
  }
  return out;
}

/** Shared by the preview and the apply, so both show and write the same numbers. */
async function calcularFilas(ctx: { db: DatabaseReader }, porcentaje: number, categoryId?: Id<"categories">) {
  validPorcentaje(porcentaje);
  const { redondeoCentavos } = await getConfiguracion(ctx);
  const products = await productosDelAlcance(ctx, categoryId);
  const filas: Fila[] = products.map((p) => ({
    productId: p._id,
    nombre: p.nombre,
    categoryId: p.categoryId,
    precioAntes: p.precio,
    precioDespues: calcularAumento(p.precio, porcentaje, redondeoCentavos),
  }));
  // R1: an increase never takes a priced dish to zero or less (nor above the sanity cap): the whole
  // operation is refused. A free dish stays free.
  if (filas.some((f) => (f.precioAntes > 0 && f.precioDespues <= 0) || f.precioDespues > PRECIO_MAX)) throw accessError("INVALID_INPUT");
  return { filas, products };
}

export const vistaPreviaAumento = authQuery({
  args: { porcentaje: v.number(), categoryId: v.optional(v.id("categories")) },
  permission: "products.write",
  handler: async (ctx, { porcentaje, categoryId }) => (await calcularFilas(ctx, porcentaje, categoryId)).filas,
});

/** One transaction: every changed price is written and audited, or none. */
export const aplicarAumento = authMutation({
  args: {
    porcentaje: v.number(),
    categoryId: v.optional(v.id("categories")),
    /** The rows the preview showed: the apply is refused if the stored prices moved since. */
    esperado: v.array(v.object({ productId: v.id("products"), precioAntes: v.number() })),
  },
  permission: "products.write",
  handler: async (ctx, { porcentaje, categoryId, esperado }) => {
    const { filas, products } = await calcularFilas(ctx, porcentaje, categoryId);
    // The same set of products with the same prices as the preview, or nothing is written.
    const visto = new Map(esperado.map((e) => [e.productId, e.precioAntes]));
    if (
      visto.size !== esperado.length ||
      visto.size !== filas.length ||
      filas.some((f) => visto.get(f.productId) !== f.precioAntes)
    ) {
      throw accessError("CONFLICT");
    }
    const byId = new Map(products.map((p) => [p._id, p]));
    let cambiados = 0;
    for (const fila of filas) {
      if (fila.precioDespues === fila.precioAntes) continue;
      await ctx.db.patch(fila.productId, {
        precio: fila.precioDespues,
        version: byId.get(fila.productId)!.version + 1,
      });
      await audit(ctx, {
        accion: "products.priceChange",
        entidad: "products",
        id: fila.productId,
        antes: { precio: fila.precioAntes },
        despues: { precio: fila.precioDespues },
        motivo: `Aumento masivo de ${porcentaje} %`,
      });
      cambiados += 1;
    }
    return { cambiados, filas };
  },
});
