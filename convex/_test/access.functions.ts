import { v } from "convex/values";
import { audit, auditWith } from "../_lib/audit";
import { accessError } from "../_lib/errors";
import {
  authAction,
  authMutation,
  authQuery,
  internalAuthMutation,
  internalAuthQuery,
  internalRecordMutation,
  internalRecordQuery,
  publicQuery,
} from "../_lib/wrappers";

/**
 * Business-like functions to exercise the wrappers. Not deployed (multi-dot
 * filename); the fixture adds this module to the convex-test module map.
 */
type PriceDb = {
  insert(table: "prices", value: { producto: string; centavos: number }): Promise<string>;
  query(table: "prices"): { collect(): Promise<{ producto: string; centavos: number }[]> };
};
const prices = (ctx: { db: unknown }) => ctx.db as PriceDb;

/** The "price mutation" of scenario S19.1. */
export const setPrice = authMutation({
  args: { producto: v.string(), centavos: v.number() },
  permission: "products.write",
  handler: async (ctx, { producto, centavos }) => {
    await prices(ctx).insert("prices", { producto, centavos });
    return null;
  },
});

export const readPrices = authQuery({
  args: {},
  permission: "products.read",
  handler: async (ctx) => (await prices(ctx).query("prices").collect()).map((p) => p.producto),
});

export const memberPing = authQuery({
  args: {},
  permission: "member",
  handler: async (ctx) => ctx.user.email,
});

export const createOrderAction = authAction({
  args: {},
  permission: "orders.create",
  handler: async (ctx) => [...ctx.permissions].length,
});

export const internalRead = internalAuthQuery({
  args: {},
  permission: "orders.read",
  handler: async (ctx) => ctx.role.clave,
});

export const internalWrite = internalAuthMutation({
  args: {},
  permission: "orders.create",
  handler: async (ctx) => ctx.membership.estado,
});

export const publicPing = publicQuery({
  args: { eco: v.string() },
  handler: async (_ctx, { eco }) => eco,
});

export const recordEmail = internalRecordQuery({
  table: "users",
  handler: async (ctx) => String(ctx.record.email),
});

export const recordTouch = internalRecordMutation({
  table: "users",
  handler: async (ctx) => ctx.record._id,
});

/** Test-only catalog: an action with a mandatory motivo (R3), none exists in the real one. */
export const TEST_CATALOG = {
  "test.anulacion": { entidad: "roles", motivoObligatorio: true },
  "test.libre": { entidad: "roles", motivoObligatorio: false },
} as const;

/** Changes data, audits, then fails: neither the change nor the audit row may persist (S11). */
export const auditThenFail = authMutation({
  args: { producto: v.string() },
  permission: "products.write",
  handler: async (ctx, { producto }) => {
    await prices(ctx).insert("prices", { producto, centavos: 1 });
    await audit(ctx, {
      accion: "roles.create",
      entidad: "roles",
      id: "test",
      antes: null,
      despues: { producto },
    });
    throw accessError("CONFLICT");
  },
});

/** Changes data and audits in one transaction. */
export const auditThenOk = authMutation({
  args: { producto: v.string() },
  permission: "products.write",
  handler: async (ctx, { producto }) => {
    await prices(ctx).insert("prices", { producto, centavos: 1 });
    await audit(ctx, {
      accion: "roles.create",
      entidad: "roles",
      id: "test",
      antes: null,
      despues: { producto, tokenIdentifier: "secreto", nested: { apiToken: "x", ok: 1 } },
    });
    return null;
  },
});

/** Mandatory-motivo mechanism against the test catalog. */
export const auditWithMotivo = authMutation({
  args: {
    accion: v.string(),
    motivo: v.optional(v.string()),
    autorizadoPor: v.optional(v.id("users")),
  },
  permission: "products.write",
  handler: async (ctx, { accion, motivo, autorizadoPor }) => {
    await prices(ctx).insert("prices", { producto: "anulado", centavos: 1 });
    await auditWith(TEST_CATALOG, ctx, {
      accion,
      entidad: "roles",
      id: "test",
      antes: { a: 1 },
      despues: null,
      motivo,
      autorizadoPor,
    });
    return null;
  },
});

/** Audit with an action outside the real catalog / with the wrong entity. */
export const auditBogus = authMutation({
  args: { accion: v.string(), entidad: v.string() },
  permission: "products.write",
  handler: async (ctx, { accion, entidad }) => {
    await audit(ctx, { accion, entidad, id: "x", antes: null, despues: null } as never);
    return null;
  },
});
