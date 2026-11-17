import { v, type ObjectType, type PropertyValidators } from "convex/values";
import { internal } from "../_generated/api";
import type { Doc, Id, TableNames } from "../_generated/dataModel";
import {
  action,
  internalAction,
  internalMutation,
  internalQuery,
  mutation,
  query,
  type ActionCtx,
  type DatabaseReader,
  type MutationCtx,
  type QueryCtx,
} from "../_generated/server";
import { tenancyError } from "./errors";
import { markWrapped } from "./marker";
import { effectivePermissions, requirePermission } from "./permissions";
import {
  resolveMember,
  resolvePublic,
  resolveRecord,
  tokenOf,
  type Member,
  type RecordDoc,
} from "./resolve";

export { can, requirePermission } from "./permissions";
export { getTenancyMarker, isIdentityLevel, isTenancyWrapped, markIdentityLevel } from "./marker";
export { tenancyError } from "./errors";

/**
 * Tenancy wrappers (ADR-006). The tenant is resolved here, from the identity or
 * from the processed record, before the handler runs; it is never an argument.
 * Every handler receives a ctx with the resolved `tenant`.
 */

/** What a member-level handler receives on top of the Convex ctx. */
export type TenantBase = Member & { permissions: ReadonlySet<string> };
export type TenantQueryCtx = QueryCtx & TenantBase;
export type TenantMutationCtx = MutationCtx & TenantBase;
export type TenantActionCtx = ActionCtx & TenantBase;
export type PublicTenantQueryCtx = QueryCtx & { tenant: Doc<"tenants"> };
/** Record processors have no member: tenant and the processed record only. */
export type RecordQueryCtx = QueryCtx & { tenant: Doc<"tenants">; record: RecordDoc };
export type RecordMutationCtx = MutationCtx & { tenant: Doc<"tenants">; record: RecordDoc };
export type RecordActionCtx = ActionCtx & { tenant: Doc<"tenants">; record: RecordDoc };

type TenantDef<Ctx, Args extends PropertyValidators, R> = {
  args: Args;
  /** A catalog permission or `"member"` (any valid member). */
  permission: string;
  handler: (ctx: Ctx, args: ObjectType<Args>) => R | Promise<R>;
};
type RecordDef<Ctx, R> = {
  /** Table of the processed record; it must have `tenantId`. */
  table: string;
  handler: (ctx: Ctx, args: { recordId: string }) => R | Promise<R>;
};
type PublicDef<Args extends PropertyValidators, R> = {
  args: Args;
  handler: (ctx: PublicTenantQueryCtx, args: ObjectType<Args>) => R | Promise<R>;
};

const recordArgs = { recordId: v.string() };

type AnyValidator = {
  kind?: string;
  tableName?: string;
  fields?: Record<string, AnyValidator>;
  element?: AnyValidator;
  members?: AnyValidator[];
  key?: AnyValidator;
  value?: unknown;
};

/** Path of the first `v.id("tenants")` inside a validator, or null. */
function findTenantId(validator: AnyValidator, path: string): string | null {
  switch (validator.kind) {
    case "id":
      return validator.tableName === "tenants" ? path : null;
    case "object":
      for (const [name, field] of Object.entries(validator.fields ?? {})) {
        const found = findTenantId(field, `${path}.${name}`);
        if (found !== null) return found;
      }
      return null;
    case "array":
      return validator.element ? findTenantId(validator.element, `${path}[]`) : null;
    case "union":
      for (const member of validator.members ?? []) {
        const found = findTenantId(member, path);
        if (found !== null) return found;
      }
      return null;
    case "record":
      return (
        (validator.key ? findTenantId(validator.key, `${path}{key}`) : null) ??
        (validator.value ? findTenantId(validator.value as AnyValidator, `${path}{}`) : null)
      );
    default:
      return null; // literal's `value` is a primitive, not a validator
  }
}

/** R1: no argument may select the tenant, by name or by type (`v.id("tenants")`). */
function checkArgs(args: PropertyValidators, reserved: string[]) {
  for (const name of reserved) {
    if (name in args) {
      throw new Error(`Argument "${name}" is reserved: the tenant is never taken from client arguments`);
    }
  }
  for (const [name, validator] of Object.entries(args)) {
    const at = findTenantId(validator as unknown as AnyValidator, name);
    if (at !== null) {
      throw new Error(
        `Argument "${at}" uses v.id("tenants"): the tenant is never taken from client arguments (R1)`,
      );
    }
  }
}
const CLIENT_RESERVED = ["tenantId", "recordId", "slug", "host"];

function checkPermission(permission: string) {
  if (permission === "" || permission === "none") {
    throw new Error('Tenant wrappers need a permission or "member"; "none" is for processors');
  }
}

function withPermissions(member: Member): TenantBase {
  return { ...member, permissions: effectivePermissions(member.role, member.membership) };
}

function authorize(base: TenantBase, permission: string): TenantBase {
  if (permission !== "member") requirePermission(base, permission);
  return base;
}

/** Queries and mutations: the ctx has `db` and `auth`. */
async function enterDb(
  ctx: { db: DatabaseReader; auth: QueryCtx["auth"] },
  access: "read" | "write",
  permission: string,
): Promise<TenantBase> {
  const member = await resolveMember(ctx, await tokenOf(ctx), access);
  return authorize(withPermissions(member), permission);
}

/** Actions have no `db`: resolve through the identity-level internal query. */
async function enterAction(ctx: ActionCtx, permission: string): Promise<TenantBase> {
  const tokenIdentifier = await tokenOf(ctx);
  const member: Member = await ctx.runQuery(internal._lib.resolve.resolveForAction, {
    tokenIdentifier,
    access: "write",
  });
  return authorize(withPermissions(member), permission);
}

export function tenantQuery<Args extends PropertyValidators, R>(
  def: TenantDef<TenantQueryCtx, Args, R>,
) {
  checkArgs(def.args, CLIENT_RESERVED);
  checkPermission(def.permission);
  return markWrapped(
    query({
      args: def.args,
      handler: async (ctx, args: ObjectType<Args>) =>
        def.handler({ ...ctx, ...(await enterDb(ctx, "read", def.permission)) }, args),
    }),
    "tenantQuery",
    def.permission,
  );
}

export function tenantMutation<Args extends PropertyValidators, R>(
  def: TenantDef<TenantMutationCtx, Args, R>,
) {
  checkArgs(def.args, CLIENT_RESERVED);
  checkPermission(def.permission);
  return markWrapped(
    mutation({
      args: def.args,
      handler: async (ctx, args: ObjectType<Args>) =>
        def.handler({ ...ctx, ...(await enterDb(ctx, "write", def.permission)) }, args),
    }),
    "tenantMutation",
    def.permission,
  );
}

export function tenantAction<Args extends PropertyValidators, R>(
  def: TenantDef<TenantActionCtx, Args, R>,
) {
  checkArgs(def.args, CLIENT_RESERVED);
  checkPermission(def.permission);
  return markWrapped(
    action({
      args: def.args,
      handler: async (ctx, args: ObjectType<Args>) =>
        def.handler({ ...ctx, ...(await enterAction(ctx, def.permission)) }, args),
    }),
    "tenantAction",
    def.permission,
  );
}

export function internalTenantQuery<Args extends PropertyValidators, R>(
  def: TenantDef<TenantQueryCtx, Args, R>,
) {
  checkArgs(def.args, CLIENT_RESERVED);
  checkPermission(def.permission);
  return markWrapped(
    internalQuery({
      args: def.args,
      handler: async (ctx, args: ObjectType<Args>) =>
        def.handler({ ...ctx, ...(await enterDb(ctx, "read", def.permission)) }, args),
    }),
    "internalTenantQuery",
    def.permission,
  );
}

export function internalTenantMutation<Args extends PropertyValidators, R>(
  def: TenantDef<TenantMutationCtx, Args, R>,
) {
  checkArgs(def.args, CLIENT_RESERVED);
  checkPermission(def.permission);
  return markWrapped(
    internalMutation({
      args: def.args,
      handler: async (ctx, args: ObjectType<Args>) =>
        def.handler({ ...ctx, ...(await enterDb(ctx, "write", def.permission)) }, args),
    }),
    "internalTenantMutation",
    def.permission,
  );
}

export function internalTenantAction<Args extends PropertyValidators, R>(
  def: TenantDef<TenantActionCtx, Args, R>,
) {
  checkArgs(def.args, CLIENT_RESERVED);
  checkPermission(def.permission);
  return markWrapped(
    internalAction({
      args: def.args,
      handler: async (ctx, args: ObjectType<Args>) =>
        def.handler({ ...ctx, ...(await enterAction(ctx, def.permission)) }, args),
    }),
    "internalTenantAction",
    def.permission,
  );
}

/** Record processors (R4): only the record id comes in; the tenant is the record's. */
export function internalRecordQuery<R>(def: RecordDef<RecordQueryCtx, R>) {
  return markWrapped(
    internalQuery({
      args: recordArgs,
      handler: async (ctx, args) =>
        def.handler(
          { ...ctx, ...(await resolveRecord(ctx, def.table, args.recordId, "read")) },
          args,
        ),
    }),
    "internalRecordQuery",
    "none",
  );
}

export function internalRecordMutation<R>(def: RecordDef<RecordMutationCtx, R>) {
  return markWrapped(
    internalMutation({
      args: recordArgs,
      handler: async (ctx, args) =>
        def.handler(
          { ...ctx, ...(await resolveRecord(ctx, def.table, args.recordId, "write")) },
          args,
        ),
    }),
    "internalRecordMutation",
    "none",
  );
}

export function internalRecordAction<R>(def: RecordDef<RecordActionCtx, R>) {
  return markWrapped(
    internalAction({
      args: recordArgs,
      handler: async (ctx, args) => {
        const resolved: { tenant: Doc<"tenants">; record: RecordDoc } = await ctx.runQuery(
          internal._lib.resolve.resolveRecordForAction,
          { table: def.table, recordId: args.recordId, access: "write" },
        );
        return def.handler({ ...ctx, ...resolved }, args);
      },
    }),
    "internalRecordAction",
    "none",
  );
}

/**
 * Public pages (D1): the only function that takes the tenant from an argument,
 * and only as `slug` or `host`, never an id. Unknown or suspended → NOT_FOUND.
 * It exposes the full tenant doc: the handler must return public data only.
 */
export function publicTenantQuery<Args extends PropertyValidators, R>(def: PublicDef<Args, R>) {
  checkArgs(def.args, CLIENT_RESERVED);
  return markWrapped(
    query({
      args: {
        ...def.args,
        slug: v.optional(v.string()),
        host: v.optional(v.string()),
      },
      handler: async (ctx, { slug, host, ...rest }) => {
        const tenant = await resolvePublic(ctx, { slug, host });
        return def.handler({ ...ctx, tenant }, rest as unknown as ObjectType<Args>);
      },
    }),
    "publicTenantQuery",
    "none",
  );
}

/** S5 / R3: a record of another tenant, or a missing one, is NOT_FOUND (D5). */
export function requireSameTenant<D extends { tenantId: Id<"tenants"> }>(
  ctx: { tenant: { _id: Id<"tenants"> } },
  doc: D | null | undefined,
): D {
  if (doc === null || doc === undefined || doc.tenantId !== ctx.tenant._id) {
    throw tenancyError("NOT_FOUND");
  }
  return doc;
}

/** Validates, before relating them, that all records belong to the ctx tenant. */
export function assertSameTenant(
  ctx: { tenant: { _id: Id<"tenants"> } },
  ...docs: ({ tenantId: Id<"tenants"> } | null | undefined)[]
): void {
  for (const doc of docs) requireSameTenant(ctx, doc);
}

/** Reads a record by id and requires it to belong to the ctx tenant. */
export async function getInTenant<T extends TableNames>(
  ctx: { db: DatabaseReader; tenant: { _id: Id<"tenants"> } },
  id: Id<T>,
): Promise<Doc<T>> {
  const doc = (await ctx.db.get(id)) as (Doc<T> & { tenantId?: Id<"tenants"> }) | null;
  if (doc === null || doc.tenantId !== ctx.tenant._id) throw tenancyError("NOT_FOUND");
  return doc;
}

/**
 * D4 extension point: a guest's table access. Rejects until `mesas-y-sesiones`
 * defines it; NOT_FOUND so it hints at nothing.
 */
export async function resolveGuestAccess(): Promise<never> {
  throw tenancyError("NOT_FOUND");
}
