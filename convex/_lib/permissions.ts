import { accessError, MESSAGES } from "./errors";
import { PERMISSIONS, type Permission } from "./catalog";

/**
 * The one rule for what a role holds: a system role (dueno) always holds the whole
 * catalog, computed here and never trusted from its stored array (which goes stale
 * when a permission is added); any other role holds exactly its stored list.
 */
export function rolePermissions(role: {
  permisos: readonly string[];
  sistema?: boolean;
}): readonly string[] {
  return role.sistema === true ? PERMISSIONS : role.permisos;
}

/** Effective permissions = role permissions ∪ membership extras (re-read on every call). */
export function effectivePermissions(
  role: { permisos: readonly string[]; sistema?: boolean },
  membership: { permisosExtra: readonly string[] },
): ReadonlySet<string> {
  return new Set([...rolePermissions(role), ...membership.permisosExtra]);
}

export type PermissionCtx = {
  permissions: ReadonlySet<string>;
  user: { _id: string };
  membership: { _id: string };
};

/** S4: does the caller hold this permission? */
export function can(ctx: { permissions: ReadonlySet<string> }, permission: Permission): boolean {
  return ctx.permissions.has(permission);
}

/**
 * E4: structured log of a denied attempt. Ids and rule names only, never personal
 * data. Stays a log, never the audit ledger: a rejected mutation rolls back every
 * write, including an audit insert (L2 of odd/tasks/auditoria.md; ADR-007).
 */
function logAccessDenied(
  ctx: PermissionCtx,
  reason: string,
  detail: Record<string, string | undefined>,
) {
  console.log(
    JSON.stringify({
      event: "access_denied",
      reason,
      userId: ctx.user._id,
      membershipId: ctx.membership._id,
      ...detail,
    }),
  );
}

/** FORBIDDEN with one of the ADR-007 messages, logging the attempt. */
export function deny(
  ctx: PermissionCtx,
  reason: string,
  message: string,
  detail: Record<string, string | undefined> = {},
): never {
  logAccessDenied(ctx, reason, detail);
  throw accessError("FORBIDDEN", message);
}

/** S4: FORBIDDEN "No tenés permiso para esto" plus the logged attempt. */
export function requirePermission(ctx: PermissionCtx, permission: Permission): void {
  if (!can(ctx, permission)) {
    deny(ctx, "missing_permission", MESSAGES.noPermission, { permission });
  }
}
