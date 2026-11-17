import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

/**
 * Data model (docs/modelo-datos.md). One bar per repo (ADR-008): no tenant anywhere.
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

  /**
   * Registered customer (RF3). Independent of staff membership: a user may have a
   * customer profile, a membership, both or neither. Anonymizing (R7) keeps the row
   * (payments and audit reference it) and blanks only personal fields; `anonimizadoEn`
   * marks it and `userId` is dropped so the profile can never be reached again.
   */
  customers: defineTable({
    userId: v.optional(v.id("users")),
    nombre: v.string(),
    telefono: v.optional(v.string()),
    email: v.optional(v.string()),
    /** Privacy policy accepted at registration (R6). Not personal data: kept on anonymizing. */
    consentimiento: v.object({ version: v.string(), fecha: v.number() }),
    actualizadoEn: v.number(),
    anonimizadoEn: v.optional(v.number()),
  }).index("by_user", ["userId"]),

  /**
   * Audit ledger (docs/features/auditoria.md). Insert-only: nothing patches or deletes
   * it (R1); written only by `_lib/audit.ts`, in the same transaction as the audited
   * action (R2). `userId` is absent for system/CLI actions. `accion` and `entidad` are
   * checked against the closed catalog (`_lib/auditCatalog.ts`) when written, so a
   * retired action never invalidates old rows. `antes`/`despues` are plain snapshots
   * with no secrets. `fecha` is the server time (ms). Always read paginated; each
   * index ends in `fecha` so every filter combines with the date range.
   */
  auditLog: defineTable({
    userId: v.optional(v.id("users")),
    accion: v.string(),
    entidad: v.string(),
    entidadId: v.string(),
    antes: v.any(),
    despues: v.any(),
    motivo: v.optional(v.string()),
    autorizadoPor: v.optional(v.id("users")),
    fecha: v.number(),
  })
    .index("by_fecha", ["fecha"])
    .index("by_user", ["userId", "fecha"])
    .index("by_accion", ["accion", "fecha"])
    .index("by_entidad", ["entidad", "fecha"]),
});
