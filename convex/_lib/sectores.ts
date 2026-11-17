import type { DatabaseWriter } from "../_generated/server";
import { DEFAULT_SECTORES } from "./configuracion";

/**
 * Seeds the default production sectors (L2: cocina, parrilla, barra) that are missing.
 * Idempotent and non-destructive: existing sectors are kept as they are. Called by
 * `bootstrapOwner` (with the default roles) and by `sectores:asegurar`, so a bar that
 * was bootstrapped before this feature can seed them from the panel.
 */
export async function ensureDefaultSectors(ctx: { db: DatabaseWriter }): Promise<void> {
  for (const nombre of DEFAULT_SECTORES) {
    const existing = await ctx.db
      .query("productionSectors")
      .withIndex("by_nombre", (q) => q.eq("nombre", nombre))
      .first();
    if (existing === null) await ctx.db.insert("productionSectors", { nombre });
  }
}
