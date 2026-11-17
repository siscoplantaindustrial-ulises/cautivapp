import { v } from "convex/values";
import { tenancyError } from "../_lib/errors";
import { markIdentityLevel } from "../_lib/marker";
// Identity-level: tenant creation has no tenant to resolve (ADR-006).
// eslint-disable-next-line no-restricted-imports
import { internalMutation } from "../_generated/server";

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/**
 * Tenant creation, only from the internal CLI (S7):
 * `npx convex run tenants/admin:createTenant '{"nombre":"...","slug":"...",...}'`.
 * Creates the tenant and its system role `dueno` (`settings.manage`, L2).
 * A duplicate slug or domain → CONFLICT; nothing is written.
 */
export const createTenant = markIdentityLevel(
  internalMutation({
    args: {
      nombre: v.string(),
      slug: v.string(),
      zonaHoraria: v.string(),
      moneda: v.string(),
      dominios: v.optional(v.array(v.string())),
      modulos: v.optional(v.array(v.string())),
    },
    handler: async (ctx, args) => {
      if (!SLUG.test(args.slug)) throw tenancyError("INVALID_ARGUMENT");
      const dominios = [...new Set((args.dominios ?? []).map((d) => d.trim().toLowerCase()))];
      if (dominios.some((d) => d === "")) throw tenancyError("INVALID_ARGUMENT");

      const taken = await ctx.db
        .query("tenants")
        .withIndex("by_slug", (q) => q.eq("slug", args.slug))
        .first();
      if (taken !== null) throw tenancyError("CONFLICT");
      const all = await ctx.db.query("tenants").collect();
      if (all.some((t) => t.dominios.some((d) => dominios.includes(d)))) {
        throw tenancyError("CONFLICT");
      }

      const tenantId = await ctx.db.insert("tenants", {
        nombre: args.nombre,
        slug: args.slug,
        zonaHoraria: args.zonaHoraria,
        moneda: args.moneda,
        estado: "activo",
        dominios,
        modulos: args.modulos ?? [],
        configuracion: { horario: { diaDesde: "07:00", nocheDesde: "19:00" } },
      });
      const roleId = await ctx.db.insert("roles", {
        tenantId,
        clave: "dueno",
        nombre: "Dueño",
        permisos: ["settings.manage"],
        sistema: true,
      });
      return { tenantId, roleId };
    },
  }),
);
