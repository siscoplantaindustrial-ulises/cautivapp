import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

/**
 * Data model (docs/modelo-datos.md). One bar per repo (ADR-008): no tenant anywhere.
 * `customers` (registro de clientes) arrives with the next delivery of roles-y-acceso.
 */
export default defineSchema({
  /** Who signs in. Created and updated by `users:ensureUser` (ADR-007, E1). */
  users: defineTable({
    tokenIdentifier: v.string(),
    /** Lowercase. */
    email: v.string(),
    nombre: v.string(),
  })
    .index("by_token", ["tokenIdentifier"])
    .index("by_email", ["email"]),

  /**
   * Staff: link between a user and a role. An invitation is a membership
   * `invitada` with a normalized `email` and no `userId` (ADR-007, E2).
   */
  memberships: defineTable({
    userId: v.optional(v.id("users")),
    email: v.optional(v.string()),
    roleId: v.id("roles"),
    permisosExtra: v.array(v.string()),
    estado: v.union(v.literal("invitada"), v.literal("activa"), v.literal("desactivada")),
  })
    .index("by_user", ["userId"])
    .index("by_email", ["email"])
    .index("by_role", ["roleId"]),

  /** Sets of permissions. `dueno` is a system role and is not editable (ADR-007, E6). */
  roles: defineTable({
    clave: v.string(),
    nombre: v.string(),
    permisos: v.array(v.string()),
    sistema: v.boolean(),
  }).index("by_clave", ["clave"]),
});
