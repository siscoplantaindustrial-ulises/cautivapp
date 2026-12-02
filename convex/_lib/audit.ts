import type { Id } from "../_generated/dataModel";
import type { DatabaseWriter } from "../_generated/server";
import {
  AUDIT_CATALOG,
  type AuditAccion,
  type AuditActionDef,
  type AuditEntidad,
} from "./auditCatalog";
import { accessError } from "./errors";

/**
 * `auditLog` ledger writer (docs/features/auditoria.md). This file holds the ONLY
 * write to the table: an insert. Nothing patches, replaces or deletes audit rows
 * (R1); `convex/audit.test.ts` scans every deployable module to keep it so.
 */

/**
 * Only a mutation context fits: `db` must be a `DatabaseWriter`, which a query or
 * action ctx lacks (S10: writing is internal). The actor is the resolved `ctx.user`
 * (absent for CLI/system actions); it is never an argument.
 */
export type AuditCtx = { db: DatabaseWriter; user?: { _id: Id<"users"> } };

type EntryOf<A extends AuditAccion> = {
  accion: A;
  entidad: (typeof AUDIT_CATALOG)[A]["entidad"];
  /** Id of the audited record. */
  id: string;
  antes: unknown;
  despues: unknown;
  motivo?: string;
  /** Second person who authorized the action (must be an existing user). */
  autorizadoPor?: Id<"users">;
};
export type AuditEntry = { [A in AuditAccion]: EntryOf<A> }[AuditAccion];

const SECRET_KEY = /token|secret|password|authorization/i;
const MOTIVO_MAX = 500;

/** Plain, JSON-like copy: no undefined, no functions, no secret-looking keys. */
export function plain(value: unknown): unknown {
  if (value === undefined || value === null) return null;
  if (typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw accessError("INVALID_INPUT");
    return value;
  }
  if (Array.isArray(value)) return value.map(plain);
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, inner] of Object.entries(value as Record<string, unknown>)) {
      if (inner === undefined || SECRET_KEY.test(key)) continue;
      out[key] = plain(inner);
    }
    return out;
  }
  throw accessError("INVALID_INPUT");
}

/**
 * Same as `audit` against an explicit catalog. Exists so the mandatory-motivo
 * mechanism (R3) can be exercised with a test-only catalog; features call `audit`.
 */
export async function auditWith(
  catalog: Readonly<Record<string, AuditActionDef>>,
  ctx: AuditCtx,
  entry: {
    accion: string;
    entidad: AuditEntidad;
    id: string;
    antes: unknown;
    despues: unknown;
    motivo?: string;
    autorizadoPor?: Id<"users">;
  },
): Promise<Id<"auditLog">> {
  const def = Object.prototype.hasOwnProperty.call(catalog, entry.accion)
    ? catalog[entry.accion]
    : undefined;
  if (def === undefined || def.entidad !== entry.entidad) throw accessError("INVALID_INPUT");
  if (typeof entry.id !== "string" || entry.id === "") throw accessError("INVALID_INPUT");
  const motivo = entry.motivo?.trim();
  if (motivo !== undefined && motivo.length > MOTIVO_MAX) throw accessError("INVALID_INPUT");
  if (def.motivoObligatorio && (motivo === undefined || motivo === "")) {
    throw accessError("INVALID_INPUT");
  }
  if (entry.autorizadoPor !== undefined && (await ctx.db.get(entry.autorizadoPor)) === null) {
    throw accessError("INVALID_INPUT");
  }
  // A failure here propagates: the whole mutation fails and rolls back (R2).
  return ctx.db.insert("auditLog", {
    userId: ctx.user?._id,
    accion: entry.accion,
    entidad: entry.entidad,
    entidadId: entry.id,
    antes: plain(entry.antes),
    despues: plain(entry.despues),
    motivo: motivo === "" ? undefined : motivo,
    autorizadoPor: entry.autorizadoPor,
    fecha: Date.now(),
  });
}

/** Records a sensitive operation in the same transaction as the operation itself (R2). */
export const audit = (ctx: AuditCtx, entry: AuditEntry) => auditWith(AUDIT_CATALOG, ctx, entry);
