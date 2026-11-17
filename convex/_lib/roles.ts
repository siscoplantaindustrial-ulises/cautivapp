import type { DatabaseWriter } from "../_generated/server";
import { DEFAULT_ROLES, PERMISSIONS } from "./catalog";

/**
 * E6: seeds the default roles that are missing. Idempotent and non-destructive:
 * existing roles keep what the dueno edited. Only the system role `dueno` is kept
 * in sync with the catalog (it always holds every permission).
 */
export async function ensureDefaultRoles(ctx: { db: DatabaseWriter }): Promise<void> {
  for (const def of DEFAULT_ROLES) {
    const existing = await ctx.db
      .query("roles")
      .withIndex("by_clave", (q) => q.eq("clave", def.clave))
      .first();
    if (existing === null) {
      await ctx.db.insert("roles", {
        clave: def.clave,
        nombre: def.nombre,
        permisos: [...def.permisos],
        sistema: def.sistema,
      });
    } else if (def.sistema && existing.permisos.length !== PERMISSIONS.length) {
      await ctx.db.patch(existing._id, { permisos: [...PERMISSIONS] });
    }
  }
}
