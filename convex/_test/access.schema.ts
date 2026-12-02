import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import schema from "../schema";

/**
 * Real tables + test-only tables, for `convexTest`. The real schema does not import
 * this file; multi-dot filenames are not deployed.
 * - `prices`: a "price mutation" target.
 * - `testPayments` / `testAudit`: stand-ins for `payments` and `auditLog`, which do not
 *   exist yet; they reference a customer, to prove anonymizing leaves them intact (R7).
 */
export const testSchema = defineSchema({
  ...schema.tables,
  prices: defineTable({ producto: v.string(), centavos: v.number() }),
  testPayments: defineTable({ customerId: v.id("customers"), monto: v.number() }),
  testAudit: defineTable({ customerId: v.id("customers"), accion: v.string() }),
});
