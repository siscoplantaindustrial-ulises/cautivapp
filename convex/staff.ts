import { v } from "convex/values";
import { audit } from "./_lib/audit";
import { accessError } from "./_lib/errors";
import {
  assertCanGrant,
  assertNotHigher,
  assertNotSelf,
  assertOwnerRemains,
  loadTarget,
  membershipView,
  validEmail,
  validPermisos,
} from "./_lib/manage";
import { effectivePermissions, rolePermissions } from "./_lib/permissions";
import { authMutation, authQuery } from "./_lib/wrappers";

/**
 * Staff management (ADR-007, Gestión). All of it needs `users.manage` (R2). The
 * R3 rules and R4 are applied in the order: NOT_FOUND, R4, rule 2 (own
 * membership), rule 3 (more permissions than the actor), rule 1 (grants),
 * then conflicts and transitions. A rejection writes nothing.
 */

export const list = authQuery({
  args: {},
  permission: "users.manage",
  handler: async (ctx) => {
    const memberships = await ctx.db.query("memberships").collect();
    return Promise.all(
      memberships.map(async (m) => {
        const user = m.userId === undefined ? null : await ctx.db.get(m.userId);
        const role = await ctx.db.get(m.roleId);
        return {
          membershipId: m._id,
          email: user?.email ?? m.email ?? null,
          nombre: user?.nombre ?? null,
          estado: m.estado,
          roleId: m.roleId,
          rolClave: role?.clave ?? null,
          rolNombre: role?.nombre ?? null,
          permisosExtra: m.permisosExtra,
          sectores: m.sectores ?? [],
        };
      }),
    );
  },
});

export const invite = authMutation({
  args: {
    email: v.string(),
    roleId: v.id("roles"),
    permisosExtra: v.optional(v.array(v.string())),
  },
  permission: "users.manage",
  handler: async (ctx, args) => {
    const email = validEmail(args.email);
    const permisosExtra = validPermisos(args.permisosExtra ?? []);
    const role = await ctx.db.get(args.roleId);
    if (role === null) throw accessError("NOT_FOUND");
    assertCanGrant(ctx, [...rolePermissions(role), ...permisosExtra]);

    const pending = await ctx.db
      .query("memberships")
      .withIndex("by_email", (q) => q.eq("email", email))
      .first();
    const users = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email))
      .collect();
    let isMember = false;
    for (const user of users) {
      const membership = await ctx.db
        .query("memberships")
        .withIndex("by_user", (q) => q.eq("userId", user._id))
        .first();
      if (membership !== null) isMember = true;
    }
    if (pending !== null || isMember) throw accessError("CONFLICT");

    const id = await ctx.db.insert("memberships", {
      email,
      roleId: role._id,
      permisosExtra,
      estado: "invitada",
    });
    await audit(ctx, {
      accion: "staff.invite",
      entidad: "memberships",
      id: id,
      antes: null,
      despues: membershipView((await ctx.db.get(id))!, role),
    });
    return null;
  },
});

export const changeRole = authMutation({
  args: { membershipId: v.id("memberships"), roleId: v.id("roles") },
  permission: "users.manage",
  handler: async (ctx, args) => {
    const target = await loadTarget(ctx, args.membershipId);
    const newRole = await ctx.db.get(args.roleId);
    if (newRole === null) throw accessError("NOT_FOUND");
    if (newRole.clave !== "dueno") await assertOwnerRemains(ctx, target.membership, target.role);
    assertNotSelf(ctx, target.membership);
    assertNotHigher(ctx, target.permisos, target.membership._id);
    assertCanGrant(ctx, effectivePermissions(newRole, target.membership));
    await ctx.db.patch(target.membership._id, { roleId: newRole._id });
    await audit(ctx, {
      accion: "staff.changeRole",
      entidad: "memberships",
      id: target.membership._id,
      antes: membershipView(target.membership, target.role),
      despues: membershipView({ ...target.membership, roleId: newRole._id }, newRole),
    });
    return null;
  },
});

export const deactivate = authMutation({
  args: { membershipId: v.id("memberships") },
  permission: "users.manage",
  handler: async (ctx, args) => {
    const target = await loadTarget(ctx, args.membershipId);
    await assertOwnerRemains(ctx, target.membership, target.role);
    assertNotSelf(ctx, target.membership);
    assertNotHigher(ctx, target.permisos, target.membership._id);
    if (target.membership.estado !== "activa") throw accessError("INVALID_TRANSITION");
    await ctx.db.patch(target.membership._id, { estado: "desactivada" });
    await audit(ctx, {
      accion: "staff.deactivate",
      entidad: "memberships",
      id: target.membership._id,
      antes: membershipView(target.membership, target.role),
      despues: membershipView({ ...target.membership, estado: "desactivada" }, target.role),
    });
    return null;
  },
});

export const reactivate = authMutation({
  args: { membershipId: v.id("memberships") },
  permission: "users.manage",
  handler: async (ctx, args) => {
    const target = await loadTarget(ctx, args.membershipId);
    assertNotSelf(ctx, target.membership);
    assertNotHigher(ctx, target.permisos, target.membership._id);
    if (target.membership.estado !== "desactivada") throw accessError("INVALID_TRANSITION");
    await ctx.db.patch(target.membership._id, { estado: "activa" });
    await audit(ctx, {
      accion: "staff.reactivate",
      entidad: "memberships",
      id: target.membership._id,
      antes: membershipView(target.membership, target.role),
      despues: membershipView({ ...target.membership, estado: "activa" }, target.role),
    });
    return null;
  },
});

export const revokeInvitation = authMutation({
  args: { membershipId: v.id("memberships") },
  permission: "users.manage",
  handler: async (ctx, args) => {
    const target = await loadTarget(ctx, args.membershipId);
    assertNotSelf(ctx, target.membership);
    assertNotHigher(ctx, target.permisos, target.membership._id);
    if (target.membership.estado !== "invitada") throw accessError("INVALID_TRANSITION");
    await ctx.db.delete(target.membership._id);
    await audit(ctx, {
      accion: "staff.revokeInvitation",
      entidad: "memberships",
      id: target.membership._id,
      antes: membershipView(target.membership, target.role),
      despues: null,
    });
    return null;
  },
});

export const setExtraPermissions = authMutation({
  args: { membershipId: v.id("memberships"), permisos: v.array(v.string()) },
  permission: "users.manage",
  handler: async (ctx, args) => {
    const permisos = validPermisos(args.permisos);
    const target = await loadTarget(ctx, args.membershipId);
    assertNotSelf(ctx, target.membership);
    assertNotHigher(ctx, target.permisos, target.membership._id);
    assertCanGrant(ctx, permisos);
    await ctx.db.patch(target.membership._id, { permisosExtra: permisos });
    await audit(ctx, {
      accion: "staff.setExtraPermissions",
      entidad: "memberships",
      id: target.membership._id,
      antes: membershipView(target.membership, target.role),
      despues: membershipView({ ...target.membership, permisosExtra: permisos }, target.role),
    });
    return null;
  },
});

/** cocina-y-barra S14: the sectors to choose from when assigning them (`staff:setSectors`). */
export const sectores = authQuery({
  args: {},
  permission: "users.manage",
  handler: async (ctx) =>
    (await ctx.db.query("productionSectors").collect()).map((s) => ({ _id: s._id, nombre: s.nombre })),
});

/**
 * cocina-y-barra S14: the production sectors whose items this member prepares; an empty
 * list means every sector. Same guards as the other staff changes.
 */
export const setSectors = authMutation({
  args: { membershipId: v.id("memberships"), sectores: v.array(v.id("productionSectors")) },
  permission: "users.manage",
  handler: async (ctx, args) => {
    const target = await loadTarget(ctx, args.membershipId);
    const sectores = [...new Set(args.sectores)];
    for (const id of sectores) {
      if ((await ctx.db.get(id)) === null) throw accessError("NOT_FOUND");
    }
    assertNotSelf(ctx, target.membership);
    assertNotHigher(ctx, target.permisos, target.membership._id);
    await ctx.db.patch(target.membership._id, { sectores });
    await audit(ctx, {
      accion: "staff.setSectors",
      entidad: "memberships",
      id: target.membership._id,
      antes: { ...membershipView(target.membership, target.role), sectores: target.membership.sectores ?? [] },
      despues: { ...membershipView(target.membership, target.role), sectores },
    });
    return null;
  },
});
