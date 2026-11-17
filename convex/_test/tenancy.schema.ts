import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import schema from "../schema";

/**
 * Business-like tables used only by the tenancy tests (ADR-006). The real schema
 * does not import this file; multi-dot filenames are not deployed.
 */
export const testTables = {
  products: defineTable({
    tenantId: v.id("tenants"),
    nombre: v.string(),
  }).index("by_tenant", ["tenantId"]),
  orders: defineTable({
    tenantId: v.id("tenants"),
    numero: v.number(),
    estado: v.union(v.literal("abierto"), v.literal("pagado")),
  }).index("by_tenant", ["tenantId"]),
  orderItems: defineTable({
    tenantId: v.id("tenants"),
    orderId: v.id("orders"),
    productId: v.id("products"),
  }).index("by_tenant_order", ["tenantId", "orderId"]),
  payments: defineTable({
    tenantId: v.id("tenants"),
    orderId: v.id("orders"),
    estado: v.union(v.literal("pendiente"), v.literal("aprobado")),
  }).index("by_tenant", ["tenantId"]),
};

/** Real tables + test tables, for `convexTest`. */
export const testSchema = defineSchema({ ...schema.tables, ...testTables });
