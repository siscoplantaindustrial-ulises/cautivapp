import { v } from "convex/values";
import { accessError } from "./_lib/errors";
import { validEmail } from "./_lib/manage";
import { ensureDefaultRoles } from "./_lib/roles";
import { internalIdentityMutation } from "./_lib/wrappers";

/**
 * S9/S5, CLI only: `npx convex run bootstrap:bootstrapOwner '{"email":"..."}'`.
 * Seeds the default roles if missing and invites the first dueno. The membership
 * becomes active on their first sign-in with a verified email (`users:ensureUser`).
 * Rejected with INVALID_TRANSITION if the bar already has an active or invited dueno.
 */
export const bootstrapOwner = internalIdentityMutation({
  args: { email: v.string() },
  handler: async (ctx, { email: raw }) => {
    const email = validEmail(raw);
    await ensureDefaultRoles(ctx);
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
    await ctx.db.insert("memberships", {
      email,
      roleId: dueno._id,
      permisosExtra: [],
      estado: "invitada",
    });
    return null;
  },
});
