import { v } from "convex/values";
import { audit } from "./_lib/audit";
import { accessError } from "./_lib/errors";
import { membershipView, validEmail } from "./_lib/manage";
import { ensureDefaultRoles } from "./_lib/roles";
import { ensureDefaultSectors } from "./_lib/sectores";
import { internalIdentityMutation } from "./_lib/wrappers";

/**
 * S9/S5, CLI only: `npx convex run bootstrap:bootstrapOwner '{"email":"..."}'`.
 * Seeds the default roles and production sectors if missing and invites the first dueno. The membership
 * becomes active on their first sign-in with a verified email (`users:ensureUser`).
 * Rejected with INVALID_TRANSITION if the bar already has an active or invited dueno.
 */
export const bootstrapOwner = internalIdentityMutation({
  args: { email: v.string() },
  handler: async (ctx, { email: raw }) => {
    const email = validEmail(raw);
    await ensureDefaultRoles(ctx);
    // Production sectors (carta-admin, L2): seeded with the roles, idempotent.
    await ensureDefaultSectors(ctx);
    const dueno = await ctx.db
      .query("roles")
      .withIndex("by_clave", (q) => q.eq("clave", "dueno"))
      .unique();
    if (dueno === null) throw accessError("INTERNAL");
    const owners = await ctx.db
      .query("memberships")
      .withIndex("by_role", (q) => q.eq("roleId", dueno._id))
      .collect();
    if (owners.some((m) => m.estado === "activa" || m.estado === "invitada")) {
      throw accessError("INVALID_TRANSITION");
    }
    const id = await ctx.db.insert("memberships", {
      email,
      roleId: dueno._id,
      permisosExtra: [],
      estado: "invitada",
    });
    // CLI action: no signed-in actor, so the row has no userId.
    await audit(ctx, {
      accion: "bootstrap.owner",
      entidad: "memberships",
      id: id,
      antes: null,
      despues: membershipView((await ctx.db.get(id))!, dueno),
    });
    return null;
  },
});
