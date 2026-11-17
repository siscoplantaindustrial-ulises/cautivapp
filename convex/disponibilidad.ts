import { v } from "convex/values";
import { getOrNotFound } from "./_lib/carta";
import { getConfiguracion } from "./_lib/configuracion";
import { SIN_VENCIMIENTO, proximoCierre } from "./_lib/tiempo";
import { authMutation } from "./_lib/wrappers";

/**
 * Availability (S5, R6, S13): `products.availability`, which kitchen and encargado hold.
 * Both are idempotent. Neither bumps `version` nor writes audit: availability is not an
 * edit of the product (no S14 notice) and is not a price.
 */

/** Sold out until the bar's next closing time, or until further notice. */
export const marcarAgotado = authMutation({
  args: { productId: v.id("products"), hastaNuevoAviso: v.boolean() },
  permission: "products.availability",
  handler: async (ctx, { productId, hastaNuevoAviso }) => {
    await getOrNotFound(ctx, productId);
    const config = await getConfiguracion(ctx);
    const agotadoHasta = hastaNuevoAviso
      ? SIN_VENCIMIENTO
      : proximoCierre(Date.now(), config.zonaHoraria, config.cierreDia);
    await ctx.db.patch(productId, { agotadoHasta });
    return null;
  },
});

export const marcarDisponible = authMutation({
  args: { productId: v.id("products") },
  permission: "products.availability",
  handler: async (ctx, { productId }) => {
    await getOrNotFound(ctx, productId);
    await ctx.db.patch(productId, { agotadoHasta: undefined });
    return null;
  },
});
