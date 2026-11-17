import { v } from "convex/values";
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
