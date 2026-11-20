import { v, type ObjectType, type PropertyValidators } from "convex/values";
import { internal } from "../_generated/api";
import {
  action,
  httpAction,
  internalAction,
  internalMutation,
  internalQuery,
  mutation,
  query,
  type ActionCtx,
  type MutationCtx,
  type QueryCtx,
} from "../_generated/server";
import { isPermission, type Permission } from "./catalog";
import { markIdentityLevel, markWrapped } from "./marker";
import { effectivePermissions, requirePermission } from "./permissions";
import type { Doc } from "../_generated/dataModel";
import { accessError } from "./errors";
import {
  findCustomerOf,
  resolveMember,
  resolveRecord,
  resolveUser,
  tokenOf,
  type Member,
  type RecordDoc,
} from "./resolve";

export { can, requirePermission } from "./permissions";
export { accessError, MESSAGES } from "./errors";
export { getAccessMarker, isAccessWrapped, isIdentityLevel } from "./marker";

/**
 * Access wrappers (ADR-007, E7). The user, membership, role and effective
 * permissions are resolved here, in the server, before the handler runs, on every
 * call. The user is never an argument. Every function declares its `permission`.
 */

/** What a member-level handler receives on top of the Convex ctx. */
export type AccessBase = Member & { permissions: ReadonlySet<string> };
export type AuthQueryCtx = QueryCtx & AccessBase;
export type AuthMutationCtx = MutationCtx & AccessBase;
export type AuthActionCtx = ActionCtx & AccessBase;
/** Record processors have no member: only the processed record. */
export type RecordQueryCtx = QueryCtx & { record: RecordDoc };
export type RecordMutationCtx = MutationCtx & { record: RecordDoc };
export type RecordActionCtx = ActionCtx & { record: RecordDoc };

type Declared = Permission | "member";
type AuthDef<Ctx, Args extends PropertyValidators, R> = {
  args: Args;
  /** A catalog permission or `"member"` (any active member; the list is pinned by a test). */
  permission: Declared;
  handler: (ctx: Ctx, args: ObjectType<Args>) => R | Promise<R>;
};
type RecordDef<Ctx, R> = {
  /** Table of the processed record. */
  table: string;
  handler: (ctx: Ctx, args: { recordId: string }) => R | Promise<R>;
};
type PlainDef<Ctx, Args extends PropertyValidators, R> = {
  args: Args;
  handler: (ctx: Ctx, args: ObjectType<Args>) => R | Promise<R>;
};

const recordArgs = { recordId: v.string() };

function checkPermission(permission: unknown) {
  if (permission !== "member" && !(typeof permission === "string" && isPermission(permission))) {
    throw new Error(
      `Access wrappers need a catalog permission or "member" as \`permission\`, got ${String(permission)}`,
    );
  }
}

function authorize(member: Member, permission: Declared): AccessBase {
  const base: AccessBase = {
    ...member,
    permissions: effectivePermissions(member.role, member.membership),
  };
  if (permission !== "member") requirePermission(base, permission);
  return base;
}

async function enterDb(ctx: QueryCtx, permission: Declared): Promise<AccessBase> {
  return authorize(await resolveMember(ctx, await tokenOf(ctx)), permission);
}

/** Actions have no `db`: resolve through the identity-level internal query. */
async function enterAction(ctx: ActionCtx, permission: Declared): Promise<AccessBase> {
  const tokenIdentifier = await tokenOf(ctx);
  const member: Member = await ctx.runQuery(internal._lib.resolve.resolveForAction, {
    tokenIdentifier,
  });
  return authorize(member, permission);
}

export function authQuery<Args extends PropertyValidators, R>(def: AuthDef<AuthQueryCtx, Args, R>) {
  checkPermission(def.permission);
  return markWrapped(
    query({
      args: def.args,
      handler: async (ctx, args: ObjectType<Args>) =>
        def.handler({ ...ctx, ...(await enterDb(ctx, def.permission)) }, args),
    }),
    "authQuery",
    def.permission,
  );
}

export function authMutation<Args extends PropertyValidators, R>(
  def: AuthDef<AuthMutationCtx, Args, R>,
) {
  checkPermission(def.permission);
  return markWrapped(
    mutation({
      args: def.args,
      handler: async (ctx, args: ObjectType<Args>) =>
        def.handler({ ...ctx, ...(await enterDb(ctx, def.permission)) }, args),
    }),
    "authMutation",
    def.permission,
  );
}

export function authAction<Args extends PropertyValidators, R>(
  def: AuthDef<AuthActionCtx, Args, R>,
) {
  checkPermission(def.permission);
  return markWrapped(
    action({
      args: def.args,
      handler: async (ctx, args: ObjectType<Args>) =>
        def.handler({ ...ctx, ...(await enterAction(ctx, def.permission)) }, args),
    }),
    "authAction",
    def.permission,
  );
}

export function internalAuthQuery<Args extends PropertyValidators, R>(
  def: AuthDef<AuthQueryCtx, Args, R>,
) {
  checkPermission(def.permission);
  return markWrapped(
    internalQuery({
      args: def.args,
      handler: async (ctx, args: ObjectType<Args>) =>
        def.handler({ ...ctx, ...(await enterDb(ctx, def.permission)) }, args),
    }),
    "internalAuthQuery",
    def.permission,
  );
}

export function internalAuthMutation<Args extends PropertyValidators, R>(
  def: AuthDef<AuthMutationCtx, Args, R>,
) {
  checkPermission(def.permission);
  return markWrapped(
    internalMutation({
      args: def.args,
      handler: async (ctx, args: ObjectType<Args>) =>
        def.handler({ ...ctx, ...(await enterDb(ctx, def.permission)) }, args),
    }),
    "internalAuthMutation",
    def.permission,
  );
}

export function internalAuthAction<Args extends PropertyValidators, R>(
  def: AuthDef<AuthActionCtx, Args, R>,
) {
  checkPermission(def.permission);
  return markWrapped(
    internalAction({
      args: def.args,
      handler: async (ctx, args: ObjectType<Args>) =>
        def.handler({ ...ctx, ...(await enterAction(ctx, def.permission)) }, args),
    }),
    "internalAuthAction",
    def.permission,
  );
}

/** Record processors (jobs, webhooks): only the record id comes in; no member. */
export function internalRecordQuery<R>(def: RecordDef<RecordQueryCtx, R>) {
  return markWrapped(
    internalQuery({
      args: recordArgs,
      handler: async (ctx, args) =>
        def.handler({ ...ctx, record: await resolveRecord(ctx, def.table, args.recordId) }, args),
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
        def.handler({ ...ctx, record: await resolveRecord(ctx, def.table, args.recordId) }, args),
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
        const record: RecordDoc = await ctx.runQuery(
          internal._lib.resolve.resolveRecordForAction,
          { table: def.table, recordId: args.recordId },
        );
        return def.handler({ ...ctx, record }, args);
      },
    }),
    "internalRecordAction",
    "none",
  );
}

/**
 * pagos-mercadopago S4: an inbound provider webhook (HTTP). No user and no identity: the
 * handler authenticates the sender by signature and only records the delivery; processing
 * re-reads everything from the provider API (R1), never from the payload. The exact list
 * is pinned by `wrapper-coverage.test.ts` (`WEBHOOKS`).
 */
export function webhookAction(handler: (ctx: ActionCtx, request: Request) => Promise<Response>) {
  return markWrapped(httpAction(handler), "webhookAction", "none");
}

/**
 * Ledger writes of webhook deliveries and their processing (S4): internal, no user. Only
 * webhook actions and their processors call them. Exact list pinned with `WEBHOOKS`.
 */
export function internalWebhookMutation<Args extends PropertyValidators, R>(def: PlainDef<MutationCtx, Args, R>) {
  return markWrapped(
    internalMutation({
      args: def.args,
      handler: async (ctx, args: ObjectType<Args>) => def.handler(ctx, args),
    }),
    "internalWebhookMutation",
    "none",
  );
}

/** Public data (carta pública): no user. The handler must return public data only. */
export function publicQuery<Args extends PropertyValidators, R>(def: PlainDef<QueryCtx, Args, R>) {
  return markWrapped(
    query({
      args: def.args,
      handler: async (ctx, args: ObjectType<Args>) => def.handler(ctx, args),
    }),
    "publicQuery",
    "none",
  );
}

/**
 * Public write (take-away confirmation): no user, no identity. Anyone can call it, so the
 * handler validates every input itself and returns only what the caller created. The
 * exact list is pinned by `wrapper-coverage.test.ts` (`PUBLIC_MUTATIONS`).
 */
export function publicMutation<Args extends PropertyValidators, R>(def: PlainDef<MutationCtx, Args, R>) {
  return markWrapped(
    mutation({
      args: def.args,
      handler: async (ctx, args: ObjectType<Args>) => def.handler(ctx, args),
    }),
    "publicMutation",
    "none",
  );
}

/**
 * Customer-level wrappers (RF3, R6, R7). A customer is a signed-in user, not a staff
 * member: these resolve the caller's own user (and own customer profile) from the
 * identity, never from an argument, and never read membership, role or permissions.
 * Handlers act only on `ctx.user` / `ctx.customer`. Markers: `"user"` (any signed-in
 * user) and `"customer"` (a registered, non-anonymized customer); both lists are
 * pinned by `wrapper-coverage.test.ts`.
 */
export type UserQueryCtx = QueryCtx & { user: Doc<"users"> };
export type UserMutationCtx = MutationCtx & { user: Doc<"users"> };
export type CustomerMutationCtx = MutationCtx & { user: Doc<"users">; customer: Doc<"customers"> };
export type CustomerQueryCtx = QueryCtx & { user: Doc<"users">; customer: Doc<"customers"> };

export function userQuery<Args extends PropertyValidators, R>(def: PlainDef<UserQueryCtx, Args, R>) {
  return markWrapped(
    query({
      args: def.args,
      handler: async (ctx, args: ObjectType<Args>) =>
        def.handler({ ...ctx, user: await resolveUser(ctx, await tokenOf(ctx)) }, args),
    }),
    "userQuery",
    "user",
  );
}

export function userMutation<Args extends PropertyValidators, R>(
  def: PlainDef<UserMutationCtx, Args, R>,
) {
  return markWrapped(
    mutation({
      args: def.args,
      handler: async (ctx, args: ObjectType<Args>) =>
        def.handler({ ...ctx, user: await resolveUser(ctx, await tokenOf(ctx)) }, args),
    }),
    "userMutation",
    "user",
  );
}

export function customerMutation<Args extends PropertyValidators, R>(
  def: PlainDef<CustomerMutationCtx, Args, R>,
) {
  return markWrapped(
    mutation({
      args: def.args,
      handler: async (ctx, args: ObjectType<Args>) => {
        const user = await resolveUser(ctx, await tokenOf(ctx));
        const customer = await findCustomerOf(ctx, user._id);
        if (customer === null) throw accessError("NOT_FOUND");
        return def.handler({ ...ctx, user, customer }, args);
      },
    }),
    "customerMutation",
    "customer",
  );
}

export function customerQuery<Args extends PropertyValidators, R>(def: PlainDef<CustomerQueryCtx, Args, R>) {
  return markWrapped(
    query({
      args: def.args,
      handler: async (ctx, args: ObjectType<Args>) => {
        const user = await resolveUser(ctx, await tokenOf(ctx));
        const customer = await findCustomerOf(ctx, user._id);
        if (customer === null) throw accessError("NOT_FOUND");
        return def.handler({ ...ctx, user, customer }, args);
      },
    }),
    "customerQuery",
    "customer",
  );
}

/**
 * Identity-level functions resolve the identity themselves (sign-in, CLI). Each one
 * must be listed in the exact list of `wrapper-coverage.test.ts`.
 */
export function identityMutation<Args extends PropertyValidators, R>(
  def: PlainDef<MutationCtx, Args, R>,
) {
  return markIdentityLevel(
    mutation({
      args: def.args,
      handler: async (ctx, args: ObjectType<Args>) => def.handler(ctx, args),
    }),
  );
}

export function internalIdentityMutation<Args extends PropertyValidators, R>(
  def: PlainDef<MutationCtx, Args, R>,
) {
  return markIdentityLevel(
    internalMutation({
      args: def.args,
      handler: async (ctx, args: ObjectType<Args>) => def.handler(ctx, args),
    }),
  );
}
