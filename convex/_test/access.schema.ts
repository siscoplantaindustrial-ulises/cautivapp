import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import schema from "../schema";

/**
 * Real tables + a test-only `prices` table, for `convexTest`. The real schema does
 * not import this file; multi-dot filenames are not deployed.
 */
export const testSchema = defineSchema({
  ...schema.tables,
  prices: defineTable({ producto: v.string(), centavos: v.number() }),
});
