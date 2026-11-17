import { v } from "convex/values";
import type { Id } from "../_generated/dataModel";
import {
  assertSameTenant,
  getInTenant,
  internalRecordAction,
  internalRecordMutation,
  internalRecordQuery,
  internalTenantAction,
  internalTenantMutation,
  internalTenantQuery,
  publicTenantQuery,
  requireSameTenant,
  tenancyError,
  tenantAction,
  tenantMutation,
  tenantQuery,
} from "../_lib/tenancy";

/**
 * Business-like functions on the test tables. Not deployed (multi-dot filename);
 * the fixture adds this module to the convex-test module map explicitly.
 */
type Loose = {
  _id: string;
  tenantId: Id<"tenants">;
  [k: string]: unknown;
};
type LooseIndex = { eq(field: string, value: unknown): LooseIndex };
type LooseDb = {
  get(id: string): Promise<Loose | null>;
  normalizeId(table: string, id: string): string | null;
  insert(table: string, value: Record<string, unknown>): Promise<string>;
  patch(id: string, value: Record<string, unknown>): Promise<void>;
  query(table: string): {
    withIndex(
      name: string,
      range: (q: LooseIndex) => unknown,
    ): { collect(): Promise<Loose[]> };
  };
};

const loose = (ctx: { db: unknown }) => ctx.db as LooseDb;

async function load(
  ctx: { db: unknown; tenant: { _id: Id<"tenants"> } },
  table: string,
  rawId: string,
): Promise<Loose> {
  const db = loose(ctx);
  const id = db.normalizeId(table, rawId);
  return requireSameTenant(ctx, id === null ? null : await db.get(id));
}

export const getOrder = tenantQuery({
  args: { orderId: v.string() },
  permission: "orders.read",
  handler: async (ctx, { orderId }) => {
    const order = await load(ctx, "orders", orderId);
    return { numero: order.numero as number, estado: order.estado as string };
  },
});

/** Same as getOrder, through the `getInTenant` helper (test tables are not in the typed model). */
export const getOrderIn = tenantQuery({
  args: { orderId: v.string() },
  permission: "orders.read",
  handler: async (ctx, { orderId }) => {
    const id = loose(ctx).normalizeId("orders", orderId);
    if (id === null) throw tenancyError("NOT_FOUND");
    const order = (await getInTenant(
      ctx as unknown as Parameters<typeof getInTenant>[0],
      id as unknown as Id<"users">,
    )) as unknown as Loose;
    return { numero: order.numero as number, estado: order.estado as string };
  },
});

export const listOrders = tenantQuery({
  args: {},
  permission: "orders.read",
  handler: async (ctx) =>
    (
      await loose(ctx)
        .query("orders")
        .withIndex("by_tenant", (q) => q.eq("tenantId", ctx.tenant._id))
        .collect()
    ).map((o) => o.numero as number),
});

export const memberPing = tenantQuery({
  args: {},
  permission: "member",
  handler: async (ctx) => ctx.tenant.slug,
});

export const createOrder = tenantMutation({
  args: { numero: v.number() },
  permission: "orders.write",
  handler: async (ctx, { numero }) => {
    await loose(ctx).insert("orders", {
      tenantId: ctx.tenant._id,
      numero,
      estado: "abierto",
    });
    return null;
  },
});

export const addItem = tenantMutation({
  args: { orderId: v.string(), productId: v.string() },
  permission: "orders.write",
  handler: async (ctx, { orderId, productId }) => {
    const order = await load(ctx, "orders", orderId);
    const product = await load(ctx, "products", productId);
    assertSameTenant(ctx, order, product);
    await loose(ctx).insert("orderItems", {
      tenantId: ctx.tenant._id,
      orderId: order._id,
      productId: product._id,
    });
    return null;
  },
});

/** Relates two raw records without loading through the tenant: R3 check only. */
export const linkRaw = tenantMutation({
  args: { orderId: v.string(), productId: v.string() },
  permission: "orders.write",
  handler: async (ctx, { orderId, productId }) => {
    const db = loose(ctx);
    const order = await db.get(db.normalizeId("orders", orderId) ?? "");
    const product = await db.get(db.normalizeId("products", productId) ?? "");
    assertSameTenant(ctx, order, product);
    return null;
  },
});

export const slugEcho = tenantAction({
  args: {},
  permission: "orders.read",
  handler: async (ctx) => ctx.tenant.slug,
});

export const internalSlug = internalTenantQuery({
  args: {},
  permission: "member",
  handler: async (ctx) => ctx.tenant.slug,
});

export const internalTouch = internalTenantMutation({
  args: { numero: v.number() },
  permission: "orders.write",
  handler: async (ctx, { numero }) => {
    await loose(ctx).insert("orders", {
      tenantId: ctx.tenant._id,
      numero,
      estado: "abierto",
    });
    return null;
  },
});

export const internalSlugAction = internalTenantAction({
  args: {},
  permission: "member",
  handler: async (ctx) => ctx.tenant.slug,
});

export const publicName = publicTenantQuery({
  args: {},
  handler: async (ctx) => ctx.tenant.nombre,
});

/** Webhook-like: marks a payment approved and its order paid, in the payment's tenant. */
export const approvePayment = internalRecordMutation({
  table: "payments",
  handler: async (ctx) => {
    const db = loose(ctx);
    const order = await load(ctx, "orders", ctx.record.orderId as string);
    await db.patch(ctx.record._id, { estado: "aprobado" });
    await db.patch(order._id, { estado: "pagado" });
    return ctx.tenant.slug;
  },
});

export const paymentTenant = internalRecordQuery({
  table: "payments",
  handler: async (ctx) => ctx.tenant.slug,
});

export const paymentTenantAction = internalRecordAction({
  table: "payments",
  handler: async (ctx) => ctx.tenant.slug,
});
