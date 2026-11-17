import { v } from "convex/values";
import { tenancyError } from "../_lib/errors";
import { markIdentityLevel } from "../_lib/marker";
import {
  findTenantBySlug,
  findUserByToken,
  findValidMembership,
  tokenOf,
} from "../_lib/resolve";
import { tenantQuery } from "../_lib/tenancy";
// Identity-level: it resolves the identity itself, before any tenant exists (ADR-006).
// eslint-disable-next-line no-restricted-imports
import { mutation } from "../_generated/server";

/**
 * D3 / R5: sets the active tenant. The membership is validated on the server;
 * a missing tenant, a foreign one and a deactivated membership all answer NOT_FOUND.
 */
export const selectTenant = markIdentityLevel(
  mutation({
    args: { slug: v.string() },
    handler: async (ctx, { slug }) => {
      const user = await findUserByToken(ctx, await tokenOf(ctx));
      if (user === null) throw tenancyError("NOT_FOUND");
      const tenant = await findTenantBySlug(ctx, slug);
      if (tenant === null) throw tenancyError("NOT_FOUND");
      if ((await findValidMembership(ctx, tenant._id, user._id)) === null) {
        throw tenancyError("NOT_FOUND");
      }
      await ctx.db.patch(user._id, { activeTenantId: tenant._id });
      return null;
    },
  }),
);

/** The tenant the caller operates in (member-level). */
export const currentTenant = tenantQuery({
  args: {},
  permission: "member",
  handler: async (ctx) => ({
    slug: ctx.tenant.slug,
    nombre: ctx.tenant.nombre,
    estado: ctx.tenant.estado,
    zonaHoraria: ctx.tenant.zonaHoraria,
    moneda: ctx.tenant.moneda,
    modulos: ctx.tenant.modulos,
    rol: ctx.role.clave,
    permisos: [...ctx.permissions].sort(),
  }),
});
