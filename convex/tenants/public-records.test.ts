// @vitest-environment edge-runtime
import { describe, expect, it } from "vitest";
import { expectCode, fn, setupTwoTenants, snapshot } from "../_test/tenancy.fixture";
import type { Fixture } from "../_test/tenancy.fixture";

const suspend = (f: Fixture, which: "a" | "b") =>
  f.t.run((ctx) => ctx.db.patch(f.tenants[which].tenantId, { estado: "suspendido" }));

describe("S4 / D1: publicTenantQuery by slug or host", () => {
  it("resolves by slug without a session", async () => {
    const f = await setupTwoTenants();
    expect(await f.t.query(fn.query("publicName"), { slug: "bar-a" })).toBe("Bar A");
    expect(await f.t.query(fn.query("publicName"), { slug: "bar-b" })).toBe("Bar B");
  });

  it("resolves by host (case-insensitive) without a session", async () => {
    const f = await setupTwoTenants();
    expect(await f.t.query(fn.query("publicName"), { host: "b.example.com" })).toBe("Bar B");
    expect(await f.t.query(fn.query("publicName"), { host: "A.Example.COM" })).toBe("Bar A");
  });

  it("the session identity does not influence the public tenant", async () => {
    const f = await setupTwoTenants();
    expect(await f.as("ownerA").query(fn.query("publicName"), { slug: "bar-b" })).toBe("Bar B");
  });

  it("unknown slug or host, none or both selectors -> NOT_FOUND", async () => {
    const f = await setupTwoTenants();
    await expectCode(f.t.query(fn.query("publicName"), { slug: "nope" }), "NOT_FOUND");
    await expectCode(f.t.query(fn.query("publicName"), { host: "nope.example.com" }), "NOT_FOUND");
    await expectCode(f.t.query(fn.query("publicName"), {}), "NOT_FOUND");
    await expectCode(
      f.t.query(fn.query("publicName"), { slug: "bar-a", host: "a.example.com" }),
      "NOT_FOUND",
    );
  });
});

describe("S13 / D2: suspended tenant", () => {
  it("owner (settings.manage) can still read", async () => {
    const f = await setupTwoTenants();
    await suspend(f, "a");
    expect(await f.as("ownerA").query(fn.query("listOrders"), {})).toEqual([1]);
    expect(await f.as("ownerA").query(fn.query("memberPing"), {})).toBe("bar-a");
  });

  it("a member without settings.manage cannot read -> TENANT_SUSPENDED", async () => {
    const f = await setupTwoTenants();
    await suspend(f, "a");
    await expectCode(f.as("multi").query(fn.query("listOrders"), {}), "TENANT_SUSPENDED");
  });

  it("owner whose settings.manage comes only from permisosExtra can still read", async () => {
    const f = await setupTwoTenants();
    await f.t.run(async (ctx) => {
      await ctx.db.patch(f.tenants.a.roleId, { permisos: [] });
      const m = await ctx.db
        .query("memberships")
        .withIndex("by_user", (q) => q.eq("userId", f.users.ownerA))
        .collect();
      for (const row of m) {
        await ctx.db.patch(row._id, {
          permisosExtra: ["settings.manage", "orders.read"],
        });
      }
    });
    await suspend(f, "a");
    expect(await f.as("ownerA").query(fn.query("listOrders"), {})).toEqual([1]);
  });

  it("internalTenantQuery follows the member rules: owner reads, non-owner → TENANT_SUSPENDED", async () => {
    const f = await setupTwoTenants();
    await suspend(f, "a");
    expect(await f.as("ownerA").query(fn.query("internalSlug"), {})).toBe("bar-a");
    await expectCode(f.as("multi").query(fn.query("internalSlug"), {}), "TENANT_SUSPENDED");
  });

  it("unauthenticated call on a suspended tenant → UNAUTHENTICATED (reveals nothing)", async () => {
    const f = await setupTwoTenants();
    await suspend(f, "a");
    const before = await snapshot(f);
    await expectCode(f.t.query(fn.query("listOrders"), {}), "UNAUTHENTICATED");
    await expectCode(
      f.t.mutation(fn.mutation("createOrder"), { numero: 5 }),
      "UNAUTHENTICATED",
    );
    await expectCode(f.t.action(fn.action("slugEcho"), {}), "UNAUTHENTICATED");
    expect(await snapshot(f)).toEqual(before);
  });

  it("a desactivada owner on a suspended tenant → NOT_FOUND, not TENANT_SUSPENDED", async () => {
    const f = await setupTwoTenants();
    await f.t.run(async (ctx) => {
      const m = await ctx.db
        .query("memberships")
        .withIndex("by_user", (q) => q.eq("userId", f.users.ownerA))
        .collect();
      for (const row of m) await ctx.db.patch(row._id, { estado: "desactivada" });
    });
    await suspend(f, "a");
    await expectCode(f.as("ownerA").query(fn.query("listOrders"), {}), "NOT_FOUND");
    await expectCode(f.as("ownerA").query(fn.query("internalSlug"), {}), "NOT_FOUND");
  });

  it("mutations are rejected even for the owner, and change nothing", async () => {
    const f = await setupTwoTenants();
    await suspend(f, "a");
    const before = await snapshot(f);
    await expectCode(
      f.as("ownerA").mutation(fn.mutation("createOrder"), { numero: 5 }),
      "TENANT_SUSPENDED",
    );
    await expectCode(
      f.as("multi").mutation(fn.mutation("internalTouch"), { numero: 5 }),
      "TENANT_SUSPENDED",
    );
    expect(await snapshot(f)).toEqual(before);
  });

  it("actions are rejected even for the owner", async () => {
    const f = await setupTwoTenants();
    await suspend(f, "a");
    await expectCode(f.as("ownerA").action(fn.action("slugEcho"), {}), "TENANT_SUSPENDED");
    await expectCode(f.as("multi").action(fn.action("internalSlugAction"), {}), "TENANT_SUSPENDED");
  });

  it("public queries answer NOT_FOUND by slug and by host", async () => {
    const f = await setupTwoTenants();
    await suspend(f, "a");
    await expectCode(f.t.query(fn.query("publicName"), { slug: "bar-a" }), "NOT_FOUND");
    await expectCode(f.t.query(fn.query("publicName"), { host: "a.example.com" }), "NOT_FOUND");
    expect(await f.t.query(fn.query("publicName"), { slug: "bar-b" })).toBe("Bar B");
  });

  it("does not affect other tenants, and reactivation restores access", async () => {
    const f = await setupTwoTenants();
    await suspend(f, "a");
    await f.as("multi").mutation(
      (await import("convex/server")).makeFunctionReference<"mutation">("tenants/session:selectTenant"),
      { slug: "bar-b" },
    );
    expect(await f.as("multi").query(fn.query("listOrders"), {})).toEqual([2]);
    await f.t.run((ctx) => ctx.db.patch(f.tenants.a.tenantId, { estado: "activo" }));
    expect(await f.as("ownerA").query(fn.query("listOrders"), {})).toEqual([1]);
    await f.as("ownerA").mutation(fn.mutation("createOrder"), { numero: 5 });
    expect(await f.t.query(fn.query("publicName"), { slug: "bar-a" })).toBe("Bar A");
  });
});

describe("S10 / R4 / S15 scenario 3: record processors take the tenant from the record", () => {
  it("a payment of A is processed in A only; B is untouched", async () => {
    const f = await setupTwoTenants();
    const bBefore = await f.t.run(async (ctx) => ({
      order: await ctx.db.get(f.b.orderId),
      payment: await ctx.db.get(f.b.paymentId),
    }));
    expect(await f.t.mutation(fn.mutation("approvePayment"), { recordId: f.a.paymentId })).toBe(
      "bar-a",
    );
    const after = await f.t.run(async (ctx) => ({
      aOrder: await ctx.db.get(f.a.orderId),
      aPayment: await ctx.db.get(f.a.paymentId),
      bOrder: await ctx.db.get(f.b.orderId),
      bPayment: await ctx.db.get(f.b.paymentId),
    }));
    expect(after.aOrder?.estado).toBe("pagado");
    expect(after.aPayment?.estado).toBe("aprobado");
    expect({ order: after.bOrder, payment: after.bPayment }).toEqual(bBefore);
  });

  it("a payment of B is processed in B", async () => {
    const f = await setupTwoTenants();
    expect(await f.t.mutation(fn.mutation("approvePayment"), { recordId: f.b.paymentId })).toBe(
      "bar-b",
    );
    expect(await f.t.query(fn.query("paymentTenant"), { recordId: f.a.paymentId })).toBe("bar-a");
    expect(await f.t.action(fn.action("paymentTenantAction"), { recordId: f.b.paymentId })).toBe(
      "bar-b",
    );
  });

  it("a payment of A referencing an order of B is rejected (R3 in the record's context)", async () => {
    const f = await setupTwoTenants();
    await f.t.run((ctx) => ctx.db.patch(f.a.paymentId, { orderId: f.b.orderId }));
    const before = await snapshot(f);
    await expectCode(
      f.t.mutation(fn.mutation("approvePayment"), { recordId: f.a.paymentId }),
      "NOT_FOUND",
      { leak: [f.b.orderId] },
    );
    expect(await snapshot(f)).toEqual(before);
  });

  it("garbage, missing and other-table ids -> NOT_FOUND, nothing changes", async () => {
    const f = await setupTwoTenants();
    const before = await snapshot(f);
    for (const recordId of ["garbage", f.a.orderId]) {
      await expectCode(f.t.mutation(fn.mutation("approvePayment"), { recordId }), "NOT_FOUND");
      await expectCode(f.t.query(fn.query("paymentTenant"), { recordId }), "NOT_FOUND");
      await expectCode(f.t.action(fn.action("paymentTenantAction"), { recordId }), "NOT_FOUND");
    }
    expect(await snapshot(f)).toEqual(before);
  });

  it("R1: a tenantId in the payload is not accepted", async () => {
    const f = await setupTwoTenants();
    const before = await snapshot(f);
    await expect(
      f.t.mutation(fn.mutation("approvePayment"), {
        recordId: f.a.paymentId,
        tenantId: f.tenants.b.tenantId,
      }),
    ).rejects.toThrow();
    expect(await snapshot(f)).toEqual(before);
  });

  it("suspended tenant: mutations and actions rejected, internal queries still read", async () => {
    const f = await setupTwoTenants();
    await suspend(f, "a");
    const before = await snapshot(f);
    await expectCode(
      f.t.mutation(fn.mutation("approvePayment"), { recordId: f.a.paymentId }),
      "TENANT_SUSPENDED",
    );
    await expectCode(
      f.t.action(fn.action("paymentTenantAction"), { recordId: f.a.paymentId }),
      "TENANT_SUSPENDED",
    );
    expect(await f.t.query(fn.query("paymentTenant"), { recordId: f.a.paymentId })).toBe("bar-a");
    expect(await snapshot(f)).toEqual(before);
  });

  it("processors are internal (not callable by clients)", async () => {
    const mod = await import("../_test/tenancy.functions");
    for (const f of [mod.approvePayment, mod.paymentTenant, mod.paymentTenantAction]) {
      expect(f.isInternal).toBe(true);
    }
  });
});
