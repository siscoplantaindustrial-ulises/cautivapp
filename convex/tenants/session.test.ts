// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { describe, expect, it } from "vitest";
import { internal } from "../_generated/api";
import { expectCode, setupTwoTenants, snapshot } from "../_test/tenancy.fixture";

const selectTenant = makeFunctionReference<"mutation", { slug: string }, null>(
  "tenants/session:selectTenant",
);
const currentTenant = makeFunctionReference<
  "query",
  Record<string, never>,
  { slug: string; nombre: string }
>("tenants/session:currentTenant");

describe("S11 / D3: selectTenant", () => {
  it("sets the active tenant for a member and returns null", async () => {
    const f = await setupTwoTenants();
    expect(await f.as("multi").mutation(selectTenant, { slug: "bar-b" })).toBeNull();
    const user = await f.t.run((ctx) => ctx.db.get(f.users.multi));
    expect(user?.activeTenantId).toBe(f.tenants.b.tenantId);
  });

  it("without membership -> NOT_FOUND and nothing changes", async () => {
    const f = await setupTwoTenants();
    const before = await snapshot(f);
    await expectCode(f.as("ownerA").mutation(selectTenant, { slug: "bar-b" }), "NOT_FOUND", {
      leak: [f.tenants.b.tenantId],
    });
    expect(await snapshot(f)).toEqual(before);
  });

  it("unknown slug is indistinguishable from a foreign one -> NOT_FOUND", async () => {
    const f = await setupTwoTenants();
    await expectCode(f.as("ownerA").mutation(selectTenant, { slug: "nope" }), "NOT_FOUND");
  });

  it("desactivada membership -> NOT_FOUND", async () => {
    const f = await setupTwoTenants();
    const before = await snapshot(f);
    await expectCode(f.as("deactivated").mutation(selectTenant, { slug: "bar-a" }), "NOT_FOUND");
    expect(await snapshot(f)).toEqual(before);
  });

  it("unauthenticated -> UNAUTHENTICATED; identity without user row -> NOT_FOUND", async () => {
    const f = await setupTwoTenants();
    await expectCode(f.t.mutation(selectTenant, { slug: "bar-a" }), "UNAUTHENTICATED");
    await expectCode(f.as("ghost").mutation(selectTenant, { slug: "bar-a" }), "NOT_FOUND");
  });

  it("a user without active tenant can pick one they belong to", async () => {
    const f = await setupTwoTenants();
    await f.as("noTenant").mutation(selectTenant, { slug: "bar-a" });
    expect(await f.as("noTenant").query(currentTenant, {})).toMatchObject({ slug: "bar-a" });
  });
});

describe("currentTenant (member-level)", () => {
  it("returns the active tenant summary", async () => {
    const f = await setupTwoTenants();
    expect(await f.as("multi").query(currentTenant, {})).toMatchObject({
      slug: "bar-a",
      nombre: "Bar A",
    });
  });

  it("unauthenticated -> UNAUTHENTICATED", async () => {
    const f = await setupTwoTenants();
    await expectCode(f.t.query(currentTenant, {}), "UNAUTHENTICATED");
  });
});

describe("S7: createTenant (internal CLI)", () => {
  it("creates the tenant with defaults and the system role dueno with settings.manage", async () => {
    const f = await setupTwoTenants();
    const { tenantId } = await f.t.mutation(internal.tenants.admin.createTenant, {
      nombre: "Bar C",
      slug: "bar-c",
      zonaHoraria: "America/Argentina/Buenos_Aires",
      moneda: "ARS",
    });
    const { tenant, roles } = await f.t.run(async (ctx) => ({
      tenant: await ctx.db.get(tenantId),
      roles: await ctx.db
        .query("roles")
        .withIndex("by_tenant_clave", (q) => q.eq("tenantId", tenantId))
        .collect(),
    }));
    expect(tenant).toMatchObject({
      nombre: "Bar C",
      slug: "bar-c",
      estado: "activo",
      dominios: [],
      modulos: [],
    });
    expect(roles).toHaveLength(1);
    expect(roles[0]).toMatchObject({
      clave: "dueno",
      sistema: true,
      permisos: ["settings.manage"],
    });
  });

  it("duplicate slug -> CONFLICT and nothing is created", async () => {
    const f = await setupTwoTenants();
    const before = await snapshot(f);
    const rolesBefore = await f.t.run((ctx) => ctx.db.query("roles").collect());
    await expectCode(
      f.t.mutation(internal.tenants.admin.createTenant, {
        nombre: "Otro",
        slug: "bar-a",
        zonaHoraria: "UTC",
        moneda: "ARS",
      }),
      "CONFLICT",
    );
    expect(await snapshot(f)).toEqual(before);
    expect(await f.t.run((ctx) => ctx.db.query("roles").collect())).toEqual(rolesBefore);
  });

  it("a domain already used by another tenant -> CONFLICT", async () => {
    const f = await setupTwoTenants();
    await expectCode(
      f.t.mutation(internal.tenants.admin.createTenant, {
        nombre: "Otro",
        slug: "bar-z",
        dominios: ["A.example.com"],
        zonaHoraria: "UTC",
        moneda: "ARS",
      }),
      "CONFLICT",
    );
  });

  it("invalid slug -> INVALID_ARGUMENT", async () => {
    const f = await setupTwoTenants();
    await expectCode(
      f.t.mutation(internal.tenants.admin.createTenant, {
        nombre: "Otro",
        slug: "Bar Z!",
        zonaHoraria: "UTC",
        moneda: "ARS",
      }),
      "INVALID_ARGUMENT",
    );
  });

  it("is internal: not exposed to clients", async () => {
    const mod = await import("./admin");
    expect(mod.createTenant.isInternal).toBe(true);
    expect((mod.createTenant as { isPublic?: boolean }).isPublic).toBeUndefined();
  });
});
