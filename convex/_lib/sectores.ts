import type { DatabaseWriter } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { DEFAULT_SECTORES, SECTOR_POR_DEFECTO } from "./configuracion";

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

/**
 * cocina-y-barra L4: the sector that receives items whose product has no sector, so every
 * item lands in a queue. Seeded here when missing, like the defaults above.
 */
export async function sectorPorDefecto(ctx: { db: DatabaseWriter }): Promise<Id<"productionSectors">> {
  const existing = await ctx.db
    .query("productionSectors")
    .withIndex("by_nombre", (q) => q.eq("nombre", SECTOR_POR_DEFECTO))
    .first();
  return existing?._id ?? (await ctx.db.insert("productionSectors", { nombre: SECTOR_POR_DEFECTO }));
}

/**
 * cocina-y-barra S14: the sectors a member prepares, or `null` when none is assigned
 * (every sector). Only meaningful together with `orders.prepare`.
 */
export function sectoresAsignados(membership: Pick<Doc<"memberships">, "sectores">): Set<string> | null {
  const sectores = membership.sectores ?? [];
  return sectores.length === 0 ? null : new Set<string>(sectores);
}

export const OTRO_SECTOR_MSG = "Ese ítem es de otro sector.";
export const SECTOR_AJENO_MSG = "No tenés asignado ese sector.";

/** S3: items keep their product's sectors; an item without any goes to the default sector. */
export async function rutearItems<T extends { sectores: Id<"productionSectors">[] }>(
  ctx: { db: DatabaseWriter },
  items: T[],
): Promise<T[]> {
  if (items.every((i) => i.sectores.length > 0)) return items;
  const porDefecto = await sectorPorDefecto(ctx);
  return items.map((i) => (i.sectores.length > 0 ? i : { ...i, sectores: [porDefecto] }));
}
