import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

/**
 * Tenancy tables (docs/modelo-datos.md, ADR-006). R2: every table except the
 * globals `tenants` and `users` carries `tenantId` and its indexes start with it;
 * the exceptions live in `INDEX_EXCEPTIONS` (convex/tenants/schema-r2.test.ts).
 */
export default defineSchema({
  tenants: defineTable({
    nombre: v.string(),
    slug: v.string(),
    zonaHoraria: v.string(),
    moneda: v.string(),
    estado: v.union(v.literal("activo"), v.literal("suspendido")),
    /** Public hosts, lowercase. Not indexable (array): looked up by scan, tenants are few. */
    dominios: v.array(v.string()),
    modulos: v.array(v.string()),
    configuracion: v.object({
      /** Hours "HH:MM" at which the day / night theme starts. */
      horario: v.object({ diaDesde: v.string(), nocheDesde: v.string() }),
    }),
  }).index("by_slug", ["slug"]),

  users: defineTable({
    tokenIdentifier: v.string(),
    /** Lowercase. */
    email: v.string(),
    nombre: v.string(),
    activeTenantId: v.optional(v.id("tenants")),
  })
    .index("by_token", ["tokenIdentifier"])
    .index("by_email", ["email"]),

  memberships: defineTable({
    tenantId: v.id("tenants"),
    userId: v.optional(v.id("users")),
    /** Normalized email of an invitation (no userId yet). */
    email: v.optional(v.string()),
    roleId: v.id("roles"),
    permisosExtra: v.array(v.string()),
    estado: v.union(v.literal("invitada"), v.literal("activa"), v.literal("desactivada")),
  })
    .index("by_tenant_user", ["tenantId", "userId"])
    .index("by_tenant_email", ["tenantId", "email"])
    .index("by_tenant_role", ["tenantId", "roleId"])
    // R2 exceptions (ADR-006): identity-level lookups across tenants.
    .index("by_user", ["userId"])
    .index("by_email", ["email"]),

  roles: defineTable({
    tenantId: v.id("tenants"),
    clave: v.string(),
    nombre: v.string(),
    permisos: v.array(v.string()),
    sistema: v.boolean(),
  }).index("by_tenant_clave", ["tenantId", "clave"]),
});
