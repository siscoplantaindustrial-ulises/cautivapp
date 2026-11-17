// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { describe, expect, it } from "vitest";
import {
  expectCode,
  fn,
  setupTwoTenants,
  snapshot,
} from "../_test/tenancy.fixture";

describe("S15 scenario 1 / S14: cross-tenant read answers not found", () => {
  it("user of A asks for an order of B by id → NOT_FOUND, no ids leaked", async () => {
    const f = await setupTwoTenants();
    const before = await snapshot(f);
    await expectCode(
      f.as("ownerA").query(fn.query("getOrder"), { orderId: f.b.orderId }),
      "NOT_FOUND",
      { leak: [f.b.orderId, f.tenants.b.tenantId] },
    );
    expect(await snapshot(f)).toEqual(before);
  });

  it("getInTenant: a record of B read by a user of A → NOT_FOUND, nothing changes", async () => {
    const f = await setupTwoTenants();
    const before = await snapshot(f);
    await expectCode(
      f.as("ownerA").query(fn.query("getOrderIn"), { orderId: f.b.orderId }),
      "NOT_FOUND",
      { leak: [f.b.orderId, f.tenants.b.tenantId] },
    );
    expect(await snapshot(f)).toEqual(before);
    expect(
      await f.as("ownerA").query(fn.query("getOrderIn"), { orderId: f.a.orderId }),
    ).toEqual({ numero: 1, estado: "abierto" });
  });

  it("a foreign record is indistinguishable from a missing one", async () => {
    const f = await setupTwoTenants();
    const missing = await f.t.run(async (ctx) => {
      const id = await ctx.db.insert("orders", {
        tenantId: f.tenants.a.tenantId,
        numero: 99,
        estado: "abierto",
      });
      await ctx.db.delete(id);
      return id;
    });
    const asA = f.as("ownerA");
    await expectCode(asA.query(fn.query("getOrder"), { orderId: missing }), "NOT_FOUND");
    await expectCode(asA.query(fn.query("getOrder"), { orderId: "garbage" }), "NOT_FOUND");
  });

  it("an own record is returned", async () => {
    const f = await setupTwoTenants();
    expect(
      await f.as("ownerA").query(fn.query("getOrder"), { orderId: f.a.orderId }),
    ).toEqual({ numero: 1, estado: "abierto" });
  });
});

describe("S15 scenario 2 / R3: relating records of different tenants is rejected", () => {
  it("adds a product of B to an order of A → NOT_FOUND and nothing changes", async () => {
    const f = await setupTwoTenants();
    const before = await snapshot(f);
    await expectCode(
      f.as("ownerA").mutation(fn.mutation("addItem"), {
        orderId: f.a.orderId,
        productId: f.b.productId,
      }),
      "NOT_FOUND",
      { leak: [f.b.productId] },
    );
    expect(await snapshot(f)).toEqual(before);
  });

  it("assertSameTenant rejects raw records of different tenants (relation check)", async () => {
    const f = await setupTwoTenants();
    const before = await snapshot(f);
    await expectCode(
      f.as("ownerA").mutation(fn.mutation("linkRaw"), {
        orderId: f.a.orderId,
        productId: f.b.productId,
      }),
      "NOT_FOUND",
    );
    expect(await snapshot(f)).toEqual(before);
  });

  it("relating two records of the same tenant works", async () => {
    const f = await setupTwoTenants();
    await f.as("ownerA").mutation(fn.mutation("addItem"), {
      orderId: f.a.orderId,
      productId: f.a.productId,
    });
    expect((await snapshot(f)).items).toHaveLength(1);
  });
});

describe("S15 scenario 4 / R5: a user in A and B only sees the active tenant", () => {
  it("does not see data of B while operating in A, and sees it after selectTenant", async () => {
    const f = await setupTwoTenants();
    const multi = f.as("multi");
    expect(await multi.query(fn.query("listOrders"), {})).toEqual([1]);
    await expectCode(
      multi.query(fn.query("getOrder"), { orderId: f.b.orderId }),
      "NOT_FOUND",
    );
    await multi.mutation(selectTenantRef, { slug: "bar-b" });
    expect(await multi.query(fn.query("listOrders"), {})).toEqual([2]);
    await expectCode(
      multi.query(fn.query("getOrder"), { orderId: f.a.orderId }),
      "NOT_FOUND",
    );
  });
});

describe("R1: the tenant is never taken from a client argument", () => {
  it("rejects a tenantId argument sent by the client and changes nothing", async () => {
    const f = await setupTwoTenants();
    const before = await snapshot(f);
    await expect(
      f.as("ownerA").mutation(fn.mutation("createOrder"), {
        numero: 7,
        tenantId: f.tenants.b.tenantId,
      }),
    ).rejects.toThrow(/Unexpected field `tenantId`/);
    expect(await snapshot(f)).toEqual(before);
  });

  it("creates the record in the tenant resolved from the identity", async () => {
    const f = await setupTwoTenants();
    await f.as("ownerA").mutation(fn.mutation("createOrder"), { numero: 7 });
    const orders = (await snapshot(f)).orders.filter((o) => o.numero === 7);
    expect(orders.map((o) => o.tenantId)).toEqual([f.tenants.a.tenantId]);
  });

  it("wrappers refuse to be defined with a tenant-selecting argument", async () => {
    const { tenantQuery, publicTenantQuery } = await import("../_lib/tenancy");
    const { v } = await import("convex/values");
    for (const name of ["tenantId", "slug", "host"]) {
      expect(() =>
        tenantQuery({
          args: { [name]: v.string() },
          permission: "member",
          handler: async () => null,
        }),
      ).toThrow(/reserved/i);
    }
    expect(() =>
      publicTenantQuery({
        args: { slug: v.string() },
        handler: async () => null,
      }),
    ).toThrow(/reserved/i);
  });

  it("wrappers refuse v.id(\"tenants\") under any name, nested or not", async () => {
    const tenancy = await import("../_lib/tenancy");
    const { v } = await import("convex/values");
    const bad = {
      renamed: { bar: v.id("tenants") },
      optional: { bar: v.optional(v.id("tenants")) },
      object: { bar: v.object({ tenantId: v.id("tenants") }) },
      array: { bar: v.array(v.id("tenants")) },
      union: { bar: v.union(v.string(), v.object({ x: v.id("tenants") })) },
      record: { bar: v.record(v.string(), v.id("tenants")) },
    };
    const wrappers = [
      tenancy.tenantQuery,
      tenancy.tenantMutation,
      tenancy.tenantAction,
      tenancy.internalTenantQuery,
      tenancy.internalTenantMutation,
      tenancy.internalTenantAction,
    ] as unknown as ((d: unknown) => unknown)[];
    for (const [label, args] of Object.entries(bad)) {
      for (const wrap of wrappers) {
        expect(
          () => wrap({ args, permission: "member", handler: async () => null }),
          label,
        ).toThrow(/v\.id\("tenants"\)/);
      }
      expect(
        () => tenancy.publicTenantQuery({ args, handler: async () => null }),
        label,
      ).toThrow(/v\.id\("tenants"\)/);
    }
  });

  it("ids of other tables are still accepted as arguments", async () => {
    const { tenantQuery } = await import("../_lib/tenancy");
    const { v } = await import("convex/values");
    expect(() =>
      tenantQuery({
        args: { who: v.id("users"), nested: v.object({ r: v.id("roles") }) },
        permission: "member",
        handler: async () => null,
      }),
    ).not.toThrow();
  });
});

describe("identity resolution", () => {
  it("unauthenticated caller → UNAUTHENTICATED (query, mutation, action)", async () => {
    const f = await setupTwoTenants();
    const before = await snapshot(f);
    await expectCode(f.t.query(fn.query("listOrders"), {}), "UNAUTHENTICATED");
    await expectCode(
      f.t.mutation(fn.mutation("createOrder"), { numero: 5 }),
      "UNAUTHENTICATED",
    );
    await expectCode(f.t.action(fn.action("slugEcho"), {}), "UNAUTHENTICATED");
    expect(await snapshot(f)).toEqual(before);
  });

  it("authenticated identity without a user row → NOT_FOUND", async () => {
    const f = await setupTwoTenants();
    await expectCode(f.as("ghost").query(fn.query("listOrders"), {}), "NOT_FOUND");
  });

  it("user without active tenant → NOT_FOUND", async () => {
    const f = await setupTwoTenants();
    await expectCode(f.as("noTenant").query(fn.query("listOrders"), {}), "NOT_FOUND");
  });

  it("active tenant without membership → NOT_FOUND (never trusts activeTenantId alone)", async () => {
    const f = await setupTwoTenants();
    await expectCode(f.as("outsider").query(fn.query("listOrders"), {}), "NOT_FOUND");
  });

  it("desactivada membership → NOT_FOUND on the next call, mutation changes nothing", async () => {
    const f = await setupTwoTenants();
    const before = await snapshot(f);
    await expectCode(f.as("deactivated").query(fn.query("listOrders"), {}), "NOT_FOUND");
    await expectCode(
      f.as("deactivated").mutation(fn.mutation("createOrder"), { numero: 5 }),
      "NOT_FOUND",
    );
    await expectCode(f.as("deactivated").action(fn.action("slugEcho"), {}), "NOT_FOUND");
    expect(await snapshot(f)).toEqual(before);
  });

  it("access is re-read on every call: deactivating a live member cuts access", async () => {
    const f = await setupTwoTenants();
    const asMulti = f.as("multi");
    expect(await asMulti.query(fn.query("listOrders"), {})).toEqual([1]);
    await f.t.run(async (ctx) => {
      const m = await ctx.db
        .query("memberships")
        .withIndex("by_user", (q) => q.eq("userId", f.users.multi))
        .collect();
      for (const row of m) await ctx.db.patch(row._id, { estado: "desactivada" });
    });
    await expectCode(asMulti.query(fn.query("listOrders"), {}), "NOT_FOUND");
  });

  it("invitada membership with userId is valid", async () => {
    const f = await setupTwoTenants();
    expect(await f.as("invited").query(fn.query("listOrders"), {})).toEqual([1]);
  });
});

describe("permissions: role.permisos ∪ membership.permisosExtra", () => {
  it("a member lacking the permission → FORBIDDEN, nothing changes", async () => {
    const f = await setupTwoTenants();
    await f.t.run(async (ctx) => {
      const role = await ctx.db
        .query("roles")
        .withIndex("by_tenant_clave", (q) =>
          q.eq("tenantId", f.tenants.a.tenantId).eq("clave", "mozo"),
        )
        .unique();
      await ctx.db.patch(role!._id, { permisos: [] });
    });
    const before = await snapshot(f);
    await expectCode(
      f.as("multi").mutation(fn.mutation("createOrder"), { numero: 5 }),
      "FORBIDDEN",
    );
    await expectCode(f.as("multi").query(fn.query("listOrders"), {}), "FORBIDDEN");
    expect(await snapshot(f)).toEqual(before);
  });

  it("permisosExtra grants what the role lacks; the role grants what extra lacks", async () => {
    const f = await setupTwoTenants();
    // ownerA's role only has settings.manage; orders.* come from permisosExtra.
    expect(await f.as("ownerA").query(fn.query("listOrders"), {})).toEqual([1]);
    // multi's role has orders.*; extra is empty.
    expect(await f.as("multi").query(fn.query("listOrders"), {})).toEqual([1]);
  });

  it("'member' accepts any valid member", async () => {
    const f = await setupTwoTenants();
    expect(await f.as("multi").query(fn.query("memberPing"), {})).toBe("bar-a");
  });
});

describe("internal wrappers and actions resolve the same way", () => {
  it("internalTenantQuery / Mutation / Action resolve tenant from identity", async () => {
    const f = await setupTwoTenants();
    const multi = f.as("multi");
    expect(await multi.query(fn.query("internalSlug"), {})).toBe("bar-a");
    await multi.mutation(fn.mutation("internalTouch"), { numero: 11 });
    expect((await snapshot(f)).orders.some((o) => o.numero === 11)).toBe(true);
    expect(await multi.action(fn.action("internalSlugAction"), {})).toBe("bar-a");
  });

  it("tenantAction resolves tenant through the identity-level query", async () => {
    const f = await setupTwoTenants();
    expect(await f.as("multi").action(fn.action("slugEcho"), {})).toBe("bar-a");
    await f.as("multi").mutation(selectTenantRef, { slug: "bar-b" });
    expect(await f.as("multi").action(fn.action("slugEcho"), {})).toBe("bar-b");
  });

  it("tenantAction without the permission -> FORBIDDEN", async () => {
    const f = await setupTwoTenants();
    await f.t.run(async (ctx) => {
      const roles = await ctx.db.query("roles").collect();
      for (const r of roles) if (r.clave === "mozo") await ctx.db.patch(r._id, { permisos: [] });
    });
    await expectCode(f.as("multi").action(fn.action("slugEcho"), {}), "FORBIDDEN");
  });
});

describe("resolveGuestAccess (D4 extension point)", () => {
  it("rejects until mesas-y-sesiones exists", async () => {
    const { resolveGuestAccess } = await import("../_lib/tenancy");
    await expectCode(resolveGuestAccess(), "NOT_FOUND");
  });
});

const selectTenantRef = makeFunctionReference<"mutation", { slug: string }, null>(
  "tenants/session:selectTenant",
);
