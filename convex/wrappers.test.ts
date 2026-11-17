// @vitest-environment edge-runtime
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeFunctionReference } from "convex/server";
import { DEFAULT_ROLES } from "./_lib/catalog";
import { MSG, expectError, expectRejectedUnchanged, setup, testFn } from "./_test/access.fixture";
import { authMutation, authQuery } from "./_lib/wrappers";

afterEach(() => vi.restoreAllMocks());

const me = makeFunctionReference<"query">("users:me");
const deactivate = makeFunctionReference<"mutation">("staff:deactivate");
const price = { producto: "Cerveza", centavos: 100000 };

describe("S1/S19: a user per role sees and does only what its permissions allow", () => {
  it("each role resolves to the permissions of the matrix (role ∪ extras)", async () => {
    const f = await setup();
    for (const key of ["dueno", "encargado", "mozo", "cocina"] as const) {
      const out = (await f.as(key).query(me, {})) as { rolClave: string; permisos: string[] };
      const role = DEFAULT_ROLES.find((r) => r.clave === key)!;
      expect(out.rolClave).toBe(key);
      expect([...out.permisos].sort(), key).toEqual([...role.permisos].sort());
    }
    const gestor = (await f.as("gestor").query(me, {})) as { permisos: string[] };
    expect(gestor.permisos).toContain("users.manage");
    expect(gestor.permisos).toContain("orders.cancel");
  });

  it("S19.1 mozo calls a price mutation → rejected, nothing written", async () => {
    const f = await setup();
    await expectRejectedUnchanged(
      f,
      f.as("mozo").mutation(testFn.mutation("setPrice"), price),
      "FORBIDDEN",
      MSG.noPermission,
    );
  });

  it("encargado and cocina are rejected too; only dueno (products.write) writes", async () => {
    const f = await setup();
    for (const key of ["encargado", "cocina", "gestor"] as const) {
      await expectRejectedUnchanged(
        f,
        f.as(key).mutation(testFn.mutation("setPrice"), price),
        "FORBIDDEN",
        MSG.noPermission,
      );
    }
    await f.as("dueno").mutation(testFn.mutation("setPrice"), price);
    expect((await f.snapshot()).prices).toHaveLength(1);
    expect(await f.as("mozo").query(testFn.query("readPrices"), {})).toEqual(["Cerveza"]);
  });

  it("S17: a rejection logs `access_denied` with ids only", async () => {
    const f = await setup();
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    await expectError(
      f.as("mozo").mutation(testFn.mutation("setPrice"), price),
      "FORBIDDEN",
      MSG.noPermission,
    );
    const entries = log.mock.calls.map((c) => String(c[0])).filter((s) => s.includes("access_denied"));
    expect(entries).toHaveLength(1);
    expect(JSON.parse(entries[0])).toMatchObject({
      event: "access_denied",
      permission: "products.write",
      userId: f.users.mozo,
      membershipId: f.memberships.mozo,
    });
    expect(entries[0]).not.toContain("example.com");
  });

  it("S10: 'member' needs any active member, a permission needs that permission", async () => {
    const f = await setup();
    expect(await f.as("cocina").query(testFn.query("memberPing"), {})).toBe("cocina@example.com");
    await expectError(
      f.as("cocina").mutation(testFn.mutation("setPrice"), price),
      "FORBIDDEN",
      MSG.noPermission,
    );
  });
});

describe("identity resolution", () => {
  it("without identity → UNAUTHENTICATED", async () => {
    const f = await setup();
    await expectRejectedUnchanged(f, f.t.query(testFn.query("readPrices"), {}), "UNAUTHENTICATED");
    await expectRejectedUnchanged(
      f,
      f.t.mutation(testFn.mutation("setPrice"), price),
      "UNAUTHENTICATED",
    );
  });

  it("unknown user or user without membership → NOT_FOUND (no hint of what exists)", async () => {
    const f = await setup();
    await expectError(f.as("ghost").query(testFn.query("readPrices"), {}), "NOT_FOUND");
    await expectError(f.as("sinMembresia").query(testFn.query("readPrices"), {}), "NOT_FOUND");
  });

  it("S14/R5: a deactivated user loses access on the next call, queries and mutations", async () => {
    const f = await setup();
    expect(await f.as("mozo").query(testFn.query("readPrices"), {})).toEqual([]);
    await f.as("dueno").mutation(deactivate, { membershipId: f.memberships.mozo });
    await expectError(f.as("mozo").query(testFn.query("readPrices"), {}), "NOT_FOUND");
    await expectError(f.as("mozo").query(me, {}), "NOT_FOUND");
    await expectRejectedUnchanged(
      f,
      f.as("mozo").mutation(testFn.mutation("setPrice"), price),
      "NOT_FOUND",
    );
  });

  it("S14: a membership seeded as deactivated has no access", async () => {
    const f = await setup();
    await expectError(f.as("desactivado").query(testFn.query("readPrices"), {}), "NOT_FOUND");
  });
});

describe("S5: every wrapper kind resolves the member before the handler", () => {
  it("authAction: permission enforced, identity forwarded", async () => {
    const f = await setup();
    const perms = await f.as("mozo").action(testFn.action("createOrderAction"), {});
    expect(perms).toBe(DEFAULT_ROLES.find((r) => r.clave === "mozo")!.permisos.length);
    await expectError(
      f.as("cocina").action(testFn.action("createOrderAction"), {}),
      "FORBIDDEN",
      MSG.noPermission,
    );
    await expectError(f.as("desactivado").action(testFn.action("createOrderAction"), {}), "NOT_FOUND");
    await expectError(f.t.action(testFn.action("createOrderAction"), {}), "UNAUTHENTICATED");
  });

  it("internalAuth*: same resolution as the public ones", async () => {
    const f = await setup();
    expect(await f.as("cocina").query(testFn.query("internalRead"), {})).toBe("cocina");
    expect(await f.as("mozo").mutation(testFn.mutation("internalWrite"), {})).toBe("activa");
    await expectError(
      f.as("cocina").mutation(testFn.mutation("internalWrite"), {}),
      "FORBIDDEN",
      MSG.noPermission,
    );
  });

  it("publicQuery needs no identity; record processors have no member, only the record", async () => {
    const f = await setup();
    expect(await f.t.query(testFn.query("publicPing"), { eco: "hola" })).toBe("hola");
    expect(await f.t.query(testFn.query("recordEmail"), { recordId: f.users.mozo })).toBe(
      "mozo@example.com",
    );
    expect(await f.t.mutation(testFn.mutation("recordTouch"), { recordId: f.users.mozo })).toBe(
      f.users.mozo,
    );
    await expectError(f.t.query(testFn.query("recordEmail"), { recordId: "no-es-un-id" }), "NOT_FOUND");
    await expectError(f.t.query(testFn.query("recordEmail"), { recordId: f.roles.mozo }), "NOT_FOUND");
  });

  it("a wrapper refuses an undeclared, unknown or 'none' permission at definition time", () => {
    const handler = async () => null;
    expect(() => authQuery({ args: {}, permission: "nope" as never, handler })).toThrow(/permission/i);
    expect(() => authMutation({ args: {}, permission: "none" as never, handler })).toThrow(/permission/i);
    expect(() => authQuery({ args: {}, permission: undefined as never, handler })).toThrow(/permission/i);
  });
});
