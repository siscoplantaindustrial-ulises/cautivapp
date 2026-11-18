import { audit } from "./_lib/audit";
import { accessError } from "./_lib/errors";
import { membershipView, normalizeEmail } from "./_lib/manage";
import { findMembershipOf, findUserByToken } from "./_lib/resolve";
import { ownData } from "./_lib/self";
import { authQuery, identityMutation } from "./_lib/wrappers";

/**
 * E1/E2: runs at sign-in. Creates or updates the user from the Clerk identity and,
 * only if Clerk marks the email as verified, turns the invitation for that email
 * into the user's active membership. Returns only the caller's own data.
 */
export const ensureUser = identityMutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (identity === null) throw accessError("UNAUTHENTICATED");
    const email = normalizeEmail(identity.email ?? "");
    if (email === "") throw accessError("INVALID_INPUT");
    const nombre =
      identity.name?.trim() ||
      [identity.givenName, identity.familyName].filter(Boolean).join(" ").trim() ||
      email.split("@")[0];

    let user = await findUserByToken(ctx, identity.tokenIdentifier);
    if (user === null) {
      const userId = await ctx.db.insert("users", {
        tokenIdentifier: identity.tokenIdentifier,
        email,
        emailVerificado: identity.emailVerified === true,
        nombre,
      });
      user = (await ctx.db.get(userId))!;
    } else {
      // An unverified claim must not rewrite the stored email (E1, S16).
      const nextEmail = identity.emailVerified === true ? email : user.email;
      // avisos §6: a verified claim marks the email verified; an unverified one never clears it.
      const emailVerificado = identity.emailVerified === true || user.emailVerificado === true;
      if (user.email !== nextEmail || user.nombre !== nombre || user.emailVerificado !== emailVerificado) {
        await ctx.db.patch(user._id, { email: nextEmail, emailVerificado, nombre });
        user = { ...user, email: nextEmail, emailVerificado, nombre };
      }
    }

    let membership = await findMembershipOf(ctx, user._id);
    if (identity.emailVerified === true) {
      const invitations = (
        await ctx.db
          .query("memberships")
          .withIndex("by_email", (q) => q.eq("email", email))
          .collect()
      ).filter((m) => m.userId === undefined && m.estado === "invitada");
      for (const invitation of invitations) {
        if (membership === null) {
          // First invitation activates; the email stays out of the active row.
          await ctx.db.patch(invitation._id, {
            userId: user._id,
            estado: "activa",
            email: undefined,
          });
          membership = (await ctx.db.get(invitation._id))!;
          const invitedRole = await ctx.db.get(invitation.roleId);
          if (invitedRole === null) throw accessError("INTERNAL");
          // The activating user is the actor: ensureUser has no member ctx.
          await audit(
            { ...ctx, user },
            {
              accion: "staff.activateInvitation",
              entidad: "memberships",
              id: invitation._id,
              antes: membershipView(invitation, invitedRole),
              despues: membershipView(membership, invitedRole),
            },
          );
        } else {
          // A user has one membership: the redundant invitation is discarded.
          const discardedRole = await ctx.db.get(invitation.roleId);
          if (discardedRole === null) throw accessError("INTERNAL");
          await ctx.db.delete(invitation._id);
          await audit(
            { ...ctx, user },
            {
              accion: "staff.discardInvitation",
              entidad: "memberships",
              id: invitation._id,
              antes: membershipView(invitation, discardedRole),
              despues: null,
            },
          );
        }
      }
    }
    const role = membership === null ? null : await ctx.db.get(membership.roleId);
    return ownData(user, membership, role);
  },
});

/** Current member and effective permissions, for navigation. Any active member. */
export const me = authQuery({
  args: {},
  permission: "member",
  handler: async (ctx) => ownData(ctx.user, ctx.membership, ctx.role),
});
