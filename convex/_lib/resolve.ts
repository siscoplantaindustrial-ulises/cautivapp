import { v } from "convex/values";
import type { Doc, Id, TableNames } from "../_generated/dataModel";
import { internalQuery, type DatabaseReader } from "../_generated/server";
import { tenancyError } from "./errors";
import { markIdentityLevel } from "./marker";
import { effectivePermissions } from "./permissions";

/** `read` is a query; `write` is a mutation or an action (S13). */
export type Access = "read" | "write";

export type Member = {
  tenant: Doc<"tenants">;
  user: Doc<"users">;
  membership: Doc<"memberships">;
  role: Doc<"roles">;
};

/** A record read by a processor: any table with a tenantId. */
export type RecordDoc = {
  _id: string;
  _creationTime: number;
  tenantId: Id<"tenants">;
  [field: string]: unknown;
};

type Reader = { db: DatabaseReader };

const OWNER_PERMISSION = "settings.manage";

/** At most one row; more than one is corruption → generic INTERNAL (never ids). */
function one<T>(rows: T[]): T | null {
  if (rows.length > 1) throw tenancyError("INTERNAL");
  return rows[0] ?? null;
}

export async function tokenOf(ctx: {
  auth: { getUserIdentity(): Promise<{ tokenIdentifier: string } | null> };
}): Promise<string> {
  const identity = await ctx.auth.getUserIdentity();
  if (identity === null) throw tenancyError("UNAUTHENTICATED");
  return identity.tokenIdentifier;
}

export async function findUserByToken(ctx: Reader, tokenIdentifier: string) {
  return one(
    await ctx.db
      .query("users")
      .withIndex("by_token", (q) => q.eq("tokenIdentifier", tokenIdentifier))
      .take(2),
  );
}

export async function findTenantBySlug(ctx: Reader, slug: string) {
  return one(
    await ctx.db
      .query("tenants")
      .withIndex("by_slug", (q) => q.eq("slug", slug))
      .take(2),
  );
}

/** A membership is valid if it has a user and is not `desactivada` (ADR-007). */
export async function findValidMembership(
  ctx: Reader,
  tenantId: Id<"tenants">,
  userId: Id<"users">,
) {
  const membership = one(
    await ctx.db
      .query("memberships")
      .withIndex("by_tenant_user", (q) => q.eq("tenantId", tenantId).eq("userId", userId))
      .take(2),
  );
  if (membership === null || membership.estado === "desactivada") return null;
  return membership;
}

/**
 * identity → user → activeTenantId → membership → tenant, re-read on every call.
 * Every failure to find something is NOT_FOUND: no hint of what exists.
 */
export async function resolveMember(
  ctx: Reader,
  tokenIdentifier: string,
  access: Access,
): Promise<Member> {
  const user = await findUserByToken(ctx, tokenIdentifier);
  if (user === null || user.activeTenantId === undefined) throw tenancyError("NOT_FOUND");
  const tenant = await ctx.db.get(user.activeTenantId);
  if (tenant === null) throw tenancyError("NOT_FOUND");
  const membership = await findValidMembership(ctx, tenant._id, user._id);
  if (membership === null) throw tenancyError("NOT_FOUND");
  const role = await ctx.db.get(membership.roleId);
  if (role === null || role.tenantId !== tenant._id) throw tenancyError("INTERNAL");

  if (tenant.estado === "suspendido") {
    // S13: nothing is written; only `settings.manage` reads.
    const owner = effectivePermissions(role, membership).has(OWNER_PERMISSION);
    if (access === "write" || !owner) throw tenancyError("TENANT_SUSPENDED");
  }
  return { tenant, user, membership, role };
}

/** Record processors (R4): the tenant comes from the record, never from a payload. */
export async function resolveRecord(
  ctx: Reader,
  table: string,
  recordId: string,
  access: Access,
): Promise<{ tenant: Doc<"tenants">; record: RecordDoc }> {
  const id = ctx.db.normalizeId(table as TableNames, recordId);
  if (id === null) throw tenancyError("NOT_FOUND");
  const record = (await ctx.db.get(id)) as RecordDoc | null;
  if (record === null) throw tenancyError("NOT_FOUND");
  if (typeof record.tenantId !== "string") throw tenancyError("INTERNAL");
  const tenant = await ctx.db.get(record.tenantId);
  if (tenant === null) throw tenancyError("INTERNAL");
  // No membership here, so no owner exception: writes stop, internal reads continue.
  if (tenant.estado === "suspendido" && access === "write") {
    throw tenancyError("TENANT_SUSPENDED");
  }
  return { tenant, record };
}

/** Public pages: exactly one of slug / host. Suspended or unknown → NOT_FOUND (D1, D2). */
export async function resolvePublic(
  ctx: Reader,
  selector: { slug?: string; host?: string },
): Promise<Doc<"tenants">> {
  const { slug, host } = selector;
  if ((slug === undefined) === (host === undefined)) throw tenancyError("NOT_FOUND");
  let tenant: Doc<"tenants"> | null;
  if (slug !== undefined) {
    tenant = await findTenantBySlug(ctx, slug);
  } else {
    const wanted = host!.trim().toLowerCase();
    // `dominios` is an array, so it cannot be indexed: tenants are few (one per instance).
    const all = await ctx.db.query("tenants").collect();
    tenant = one(all.filter((t) => t.dominios.includes(wanted)));
  }
  if (tenant === null || tenant.estado === "suspendido") throw tenancyError("NOT_FOUND");
  return tenant;
}

const accessValidator = v.union(v.literal("read"), v.literal("write"));

/**
 * Identity-level: actions have no `db`, so they resolve through this query. The
 * token comes from the action's own verified identity; the function is internal.
 */
export const resolveForAction = markIdentityLevel(
  internalQuery({
    args: { tokenIdentifier: v.string(), access: accessValidator },
    handler: async (ctx, { tokenIdentifier, access }): Promise<Member> =>
      resolveMember(ctx, tokenIdentifier, access),
  }),
);

/** Identity-level: resolves the tenant of a record for `internalRecordAction`. */
export const resolveRecordForAction = markIdentityLevel(
  internalQuery({
    args: { table: v.string(), recordId: v.string(), access: accessValidator },
    handler: async (ctx, { table, recordId, access }) =>
      resolveRecord(ctx, table, recordId, access),
  }),
);
