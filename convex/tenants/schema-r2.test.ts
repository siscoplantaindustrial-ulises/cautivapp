import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { describe, expect, it } from "vitest";
import schema from "../schema";
import { testSchema, testTables } from "../_test/tenancy.schema";

/** Tables that belong to no tenant (identity / the tenant itself). */
export const GLOBAL_TABLES = ["tenants", "users"];

/**
 * Indexes that do not start with `tenantId`, with the reason. Adding one means
 * editing this list (ADR-006).
 */
export const INDEX_EXCEPTIONS: Record<string, string> = {
  "memberships.by_user":
    "finds the memberships of a user across tenants (choose tenant); identity-level, rows still carry tenantId",
  "memberships.by_email":
    "matches an invitation by verified email across tenants at sign-in; identity-level, rows still carry tenantId",
};

type Exported = {
  tables: {
    tableName: string;
    indexes: { indexDescriptor: string; fields: string[] }[];
    searchIndexes?: { indexDescriptor: string; filterFields: string[] }[];
    vectorIndexes?: { indexDescriptor: string; filterFields: string[] }[];
    documentType: { type: string; value?: Record<string, unknown> } | null;
  }[];
};

/** R2 violations of a schema, as readable strings. */
export function r2Violations(s: unknown): string[] {
  const out: string[] = [];
  const { tables } = JSON.parse((s as { export(): string }).export()) as Exported;
  for (const t of tables) {
    if (GLOBAL_TABLES.includes(t.tableName)) continue;
    const hasTenant =
      t.documentType?.type === "object" &&
      t.documentType.value !== undefined &&
      "tenantId" in t.documentType.value;
    if (!hasTenant) out.push(`${t.tableName}: missing tenantId`);
    for (const i of t.indexes) {
      const key = `${t.tableName}.${i.indexDescriptor}`;
      if (i.fields[0] !== "tenantId" && !(key in INDEX_EXCEPTIONS)) {
        out.push(`${key}: index does not start with tenantId`);
      }
    }
    for (const i of [...(t.searchIndexes ?? []), ...(t.vectorIndexes ?? [])]) {
      if (!i.filterFields.includes("tenantId")) {
        out.push(`${t.tableName}.${i.indexDescriptor}: search/vector index without tenantId filter`);
      }
    }
  }
  return out;
}

describe("S9 / R2: business tables carry tenantId and their indexes start with it", () => {
  it("the real schema complies", () => {
    expect(r2Violations(schema)).toEqual([]);
  });

  it("the test tables comply too", () => {
    expect(r2Violations(testSchema)).toEqual([]);
    expect(Object.keys(testTables).length).toBeGreaterThan(0);
  });

  it("every tenantId field is v.id(\"tenants\")", () => {
    for (const [name, table] of Object.entries(schema.tables)) {
      if (GLOBAL_TABLES.includes(name)) continue;
      const field = (table as unknown as { validator: { fields: Record<string, unknown> } })
        .validator.fields.tenantId as { kind: string; tableName: string; isOptional: string };
      expect(field, name).toBeDefined();
      expect(field.kind, name).toBe("id");
      expect(field.tableName, name).toBe("tenants");
      expect(field.isOptional, name).toBe("required");
    }
    const sample = (testSchema as unknown as { tables: typeof schema.tables }).tables;
    for (const [name, table] of Object.entries(sample)) {
      if (GLOBAL_TABLES.includes(name)) continue;
      const field = (table as unknown as { validator: { fields: Record<string, unknown> } })
        .validator.fields.tenantId as { kind: string; tableName: string };
      expect([name, field?.kind, field?.tableName]).toEqual([name, "id", "tenants"]);
    }
  });

  it("globals are exactly tenants and users, and the identity tables exist", () => {
    expect(GLOBAL_TABLES).toEqual(["tenants", "users"]);
    expect(Object.keys(schema.tables)).toEqual(
      expect.arrayContaining(["tenants", "users", "memberships", "roles"]),
    );
  });

  it("every exception names an existing index that really lacks tenantId first", () => {
    const { tables } = JSON.parse((schema as unknown as { export(): string }).export()) as Exported;
    for (const key of Object.keys(INDEX_EXCEPTIONS)) {
      const [table, index] = key.split(".");
      const found = tables
        .find((t) => t.tableName === table)
        ?.indexes.find((i) => i.indexDescriptor === index);
      expect(found, key).toBeDefined();
      expect(found?.fields[0], key).not.toBe("tenantId");
    }
  });

  it("detects a table without tenantId, an index without tenantId first and a search index", () => {
    const bad = defineSchema({
      noTenant: defineTable({ nombre: v.string() }),
      badIndex: defineTable({ tenantId: v.id("tenants"), nombre: v.string() })
        .index("by_nombre", ["nombre"])
        .searchIndex("search_nombre", { searchField: "nombre" }),
    });
    expect(r2Violations(bad)).toEqual([
      "noTenant: missing tenantId",
      "badIndex.by_nombre: index does not start with tenantId",
      "badIndex.search_nombre: search/vector index without tenantId filter",
    ]);
  });
});
