import type { Doc } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";
import { isPermission } from "./catalog";
import { accessError, MESSAGES } from "./errors";
import { deny, effectivePermissions, rolePermissions, type PermissionCtx } from "./permissions";

/**
 * Rules shared by the staff and roles functions (ADR-007): validations (S15), the
 * three R3 rules and R4. Callers apply them in this order: validations, NOT_FOUND,
 * R4, R3 rule 2, rule 3, rule 1, then conflicts and transitions.
 */

type Actor = PermissionCtx & { user: { _id: string } };

/** Plain snapshot of a membership for `antes`/`despues` of the audit ledger. */
export const membershipView = (m: Doc<"memberships">, role: Doc<"roles">) => ({
  userId: m.userId ?? null,
  email: m.email ?? null,
  roleId: m.roleId,
  rolClave: role.clave,
  permisosExtra: m.permisosExtra,
  estado: m.estado,
});

/** Plain snapshot of a role for the audit ledger. */
export const roleView = (r: Pick<Doc<"roles">, "clave" | "nombre" | "permisos" | "sistema">) => ({
  clave: r.clave,
  nombre: r.nombre,
  permisos: [...rolePermissions(r)],
  sistema: r.sistema,
});

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validEmail(raw: string): string {
  const email = normalizeEmail(raw);
  if (email.length > 254 || !EMAIL.test(email)) throw accessError("INVALID_INPUT");
  return email;
}

/** Permissions inside the catalog, deduplicated. */
export function validPermisos(permisos: readonly string[]): string[] {
  if (!permisos.every(isPermission)) throw accessError("INVALID_INPUT");
  return [...new Set(permisos)];
}

/** R3 rule 1: the actor grants only permissions it holds (role ∪ extras). */
export function assertCanGrant(ctx: Actor, permisos: Iterable<string>): void {
  for (const permiso of permisos) {
    if (!ctx.permissions.has(permiso)) deny(ctx, "grant_not_held", MESSAGES.grant);
  }
}

/** R3 rule 2: nobody modifies their own membership. */
export function assertNotSelf(ctx: Actor, target: Doc<"memberships">): void {
  if (target.userId !== undefined && target.userId === ctx.user._id) {
    deny(ctx, "self_membership", MESSAGES.self, { targetId: target._id });
  }
}

/** R3 rule 3: nobody modifies a member or a role holding permissions the actor lacks. */
export function assertNotHigher(ctx: Actor, held: Iterable<string>, targetId: string): void {
  for (const permiso of held) {
    if (!ctx.permissions.has(permiso)) deny(ctx, "higher_permissions", MESSAGES.higher, { targetId });
  }
}

export async function loadTarget(
  ctx: { db: DatabaseReader },
  membershipId: Doc<"memberships">["_id"],
) {
  const membership = await ctx.db.get(membershipId);
  if (membership === null) throw accessError("NOT_FOUND");
  const role = await ctx.db.get(membership.roleId);
  if (role === null) throw accessError("INTERNAL");
  return { membership, role, permisos: effectivePermissions(role, membership) };
}

/**
 * R4: deactivating or demoting the last active `dueno` is rejected. An invitation
 * with role `dueno` does not count as an active dueno.
 */
export async function assertOwnerRemains(
  ctx: { db: DatabaseReader },
  target: Doc<"memberships">,
  targetRole: Doc<"roles">,
): Promise<void> {
  if (target.estado !== "activa" || targetRole.clave !== "dueno") return;
  const owners = await ctx.db
    .query("memberships")
    .withIndex("by_role", (q) => q.eq("roleId", targetRole._id))
    .collect();
  if (!owners.some((o) => o._id !== target._id && o.estado === "activa")) {
    throw accessError("INVALID_TRANSITION", MESSAGES.lastOwner);
  }
}
