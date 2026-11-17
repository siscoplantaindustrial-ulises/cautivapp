import { tenancyError } from "./errors";

/**
 * Permission declared by a wrapper: a catalog permission, `"member"` (any valid
 * member; the list is fixed by a test) or `"none"` (record processors and public
 * queries, which have no member). Minimal on purpose: `roles-y-acceso` adds the catalog.
 */
export type PermissionDeclaration = string;

/** Effective permissions = role permissions ∪ membership extra permissions. */
export function effectivePermissions(
  role: { permisos: readonly string[] },
  membership: { permisosExtra: readonly string[] },
): ReadonlySet<string> {
  return new Set([...role.permisos, ...membership.permisosExtra]);
}

type WithPermissions = { permissions: ReadonlySet<string> };

export function can(ctx: WithPermissions, permission: string): boolean {
  return ctx.permissions.has(permission);
}

/** Rejects with FORBIDDEN when the member lacks the permission. */
export function requirePermission(ctx: WithPermissions, permission: string): void {
  if (!can(ctx, permission)) throw tenancyError("FORBIDDEN");
}
