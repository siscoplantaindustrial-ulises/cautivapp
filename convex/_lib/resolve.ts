import { v } from "convex/values";
import type { Doc, TableNames } from "../_generated/dataModel";
import { internalQuery, type DatabaseReader } from "../_generated/server";
import { accessError } from "./errors";
import { markIdentityLevel } from "./marker";

export type Member = {
  user: Doc<"users">;
  membership: Doc<"memberships">;
  role: Doc<"roles">;
};

/** A record read by a processor: any table. */
export type RecordDoc = { _id: string; _creationTime: number; [field: string]: unknown };

type Reader = { db: DatabaseReader };

/** At most one row; more than one is corruption → generic INTERNAL (never ids). */
export function one<T>(rows: T[]): T | null {
  if (rows.length > 1) throw accessError("INTERNAL");
  return rows[0] ?? null;
}

export async function tokenOf(ctx: {
  auth: { getUserIdentity(): Promise<{ tokenIdentifier: string } | null> };
}): Promise<string> {
  const identity = await ctx.auth.getUserIdentity();
  if (identity === null) throw accessError("UNAUTHENTICATED");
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

/** A user has at most one membership. */
export async function findMembershipOf(ctx: Reader, userId: Doc<"users">["_id"]) {
  return one(
    await ctx.db
      .query("memberships")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .take(2),
  );
}

/**
 * identity → user → membership → role, re-read on every call (R5). Every failure
 * to find something, including a `desactivada` membership, is NOT_FOUND: no hint
 * of what exists.
 */
export async function resolveMember(ctx: Reader, tokenIdentifier: string): Promise<Member> {
  const user = await findUserByToken(ctx, tokenIdentifier);
  if (user === null) throw accessError("NOT_FOUND");
  const membership = await findMembershipOf(ctx, user._id);
  if (membership === null || membership.estado === "desactivada") throw accessError("NOT_FOUND");
  const role = await ctx.db.get(membership.roleId);
  if (role === null) throw accessError("INTERNAL");
  return { user, membership, role };
}

/** Signed-in user, no membership needed. NOT_FOUND if `ensureUser` never ran. */
export async function resolveUser(ctx: Reader, tokenIdentifier: string): Promise<Doc<"users">> {
  const user = await findUserByToken(ctx, tokenIdentifier);
  if (user === null) throw accessError("NOT_FOUND");
  return user;
}

/** The caller's own live customer profile (an anonymized one has no `userId`), or null. */
export async function findCustomerOf(ctx: Reader, userId: Doc<"users">["_id"]) {
  return one(
    await ctx.db
      .query("customers")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .take(2),
  );
}

/** Record processors: no member; the record id comes from a job or a webhook. */
export async function resolveRecord(
  ctx: Reader,
  table: string,
  recordId: string,
): Promise<RecordDoc> {
  const id = ctx.db.normalizeId(table as TableNames, recordId);
  if (id === null) throw accessError("NOT_FOUND");
  const record = (await ctx.db.get(id)) as RecordDoc | null;
  if (record === null) throw accessError("NOT_FOUND");
  return record;
}

/** Actions have no `db`: they resolve through these identity-level internal queries. */
export const resolveForAction = markIdentityLevel(
  internalQuery({
    args: { tokenIdentifier: v.string() },
    handler: async (ctx, { tokenIdentifier }): Promise<Member> =>
      resolveMember(ctx, tokenIdentifier),
  }),
);

export const resolveRecordForAction = markIdentityLevel(
  internalQuery({
    args: { table: v.string(), recordId: v.string() },
    handler: async (ctx, { table, recordId }): Promise<RecordDoc> =>
      resolveRecord(ctx, table, recordId),
  }),
);
