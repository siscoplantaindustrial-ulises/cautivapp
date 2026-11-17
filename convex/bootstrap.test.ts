// @vitest-environment edge-runtime
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { makeFunctionReference } from "convex/server";
import type { DatabaseWriter } from "./_generated/server";
import { DEFAULT_ROLES, PERMISSIONS } from "./_lib/catalog";
import { ensureDefaultRoles } from "./_lib/roles";
import { MSG, expectError, expectRejectedUnchanged, setup, testModules } from "./_test/access.fixture";
import { testSchema } from "./_test/access.schema";

const bootstrap = makeFunctionReference<"mutation">("bootstrap:bootstrapOwner");
const ensureUser = makeFunctionReference<"mutation">("users:ensureUser");
const me = makeFunctionReference<"query">("users:me");
const ISSUER = "https://clerk.test";

const snapshot = (t: ReturnType<typeof convexTest>) =>
  t.run(async (ctx) => ({
    roles: await ctx.db.query("roles").collect(),
    memberships: await ctx.db.query("memberships").collect(),
    users: await ctx.db.query("users").collect(),
  }));

describe("S9/S5: bootstrapOwner({ email })", () => {
  it("on an empty bar seeds the default roles and invites the dueno; first verified sign-in activates it", async () => {
    const t = convexTest(testSchema, testModules);
    await t.mutation(bootstrap, { email: "Duena@Example.com" });
    const data = await snapshot(t);
    expect(data.roles.map((r) => r.clave).sort()).toEqual(["cocina", "dueno", "encargado", "mozo"]);
    expect(data.memberships).toHaveLength(1);
    const dueno = data.roles.find((r) => r.clave === "dueno")!;
    expect(data.memberships[0]).toMatchObject({ email: "duena@example.com", estado: "invitada", roleId: dueno._id, permisosExtra: [] });
    expect(data.memberships[0].userId).toBeUndefined();

    const session = t.withIdentity({ subject: "duena", issuer: ISSUER, email: "duena@example.com", emailVerified: true, name: "Dueña" });
    await session.mutation(ensureUser, {});
    const out = (await session.query(me, {})) as { rolClave: string; permisos: string[] };
    expect(out.rolClave).toBe("dueno");
    expect([...out.permisos].sort()).toEqual([...PERMISSIONS].sort());
  });

  it("an unverified sign-in with that email does not become dueno", async () => {
    const t = convexTest(testSchema, testModules);
    await t.mutation(bootstrap, { email: "duena@example.com" });
    const before = await snapshot(t);
    const session = t.withIdentity({ subject: "intruso", issuer: ISSUER, email: "duena@example.com", emailVerified: false });
    await session.mutation(ensureUser, {});
    const after = await snapshot(t);
    expect(after.memberships).toEqual(before.memberships);
  });

  it("INVALID_TRANSITION when the bar already has an active dueno; nothing changes", async () => {
    const f = await setup();
    await expectRejectedUnchanged(f, f.t.mutation(bootstrap, { email: "otro@example.com" }), "INVALID_TRANSITION");
  });

  it("INVALID_TRANSITION when a dueno invitation exists (a second run), roles not duplicated", async () => {
    const t = convexTest(testSchema, testModules);
    await t.mutation(bootstrap, { email: "duena@example.com" });
    const before = await snapshot(t);
    await expectError(t.mutation(bootstrap, { email: "otra@example.com" }), "INVALID_TRANSITION");
    expect(await snapshot(t)).toEqual(before);
  });

  it("with no active or invited dueno (the only one deactivated) it invites a new one", async () => {
    const f = await setup();
    await f.t.run((ctx) => ctx.db.patch(f.memberships.dueno, { estado: "desactivada" }));
    await f.t.mutation(bootstrap, { email: "nuevo@example.com" });
    const rows = (await f.snapshot()).memberships.filter((m) => m.email === "nuevo@example.com");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ estado: "invitada", roleId: f.roles.dueno });
  });

  it("INVALID_INPUT for a bad email, nothing is seeded", async () => {
    const t = convexTest(testSchema, testModules);
    await expectError(t.mutation(bootstrap, { email: "no-es-mail" }), "INVALID_INPUT");
    expect(await snapshot(t)).toEqual({ roles: [], memberships: [], users: [] });
  });

  it("is only reachable as an internal function (not through the public api)", async () => {
    const fn = (await import("./bootstrap")).bootstrapOwner as unknown as { isInternal?: boolean };
    expect(fn.isInternal).toBe(true);
  });
});

describe("E6: default roles seeding is idempotent", () => {
  it("running it twice creates each role once and does not overwrite edited roles", async () => {
    const t = convexTest(testSchema, testModules);
    const seed = () => t.run((ctx) => ensureDefaultRoles({ db: ctx.db as unknown as DatabaseWriter }));
    await seed();
    await t.run(async (ctx) => {
      const mozo = await ctx.db.query("roles").withIndex("by_clave", (q) => q.eq("clave", "mozo")).unique();
      await ctx.db.patch(mozo!._id, { permisos: ["orders.read"], nombre: "Salonero" });
    });
    await seed();
    const roles = (await snapshot(t)).roles;
    expect(roles).toHaveLength(DEFAULT_ROLES.length);
    expect(roles.find((r) => r.clave === "mozo")).toMatchObject({ permisos: ["orders.read"], nombre: "Salonero" });
  });

  it("MSG constants used by the suites match ADR-007 (guard against drift)", () => {
    expect(MSG.lastOwner).toBe("Tiene que quedar al menos un dueño activo.");
  });
});
