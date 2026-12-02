// @vitest-environment edge-runtime
import { describe, expect, it } from "vitest";
import { makeFunctionReference } from "convex/server";
import { expectError, setup } from "./_test/access.fixture";
import type { Fixture } from "./_test/access.fixture";

type Own = {
  email: string;
  nombre: string;
  estado: string | null;
  rolClave: string | null;
  rolNombre: string | null;
  permisos: string[];
};
const ensureUser = makeFunctionReference<"mutation", Record<string, never>, Own>("users:ensureUser");

const invite = (f: Fixture, email: string, roleKey: "mozo" | "cocina" = "mozo") =>
  f.t.run((ctx) =>
    ctx.db.insert("memberships", {
      email,
      roleId: f.roles[roleKey],
      permisosExtra: [],
      estado: "invitada",
    }),
  );
const membershipsOf = (f: Fixture) => f.t.run((ctx) => ctx.db.query("memberships").collect());

describe("E1: ensureUser creates and updates the user from the Clerk identity", () => {
  it("creates the user with lowercase email and name, and returns only the own data", async () => {
    const f = await setup();
    const out = await f
      .asIdentity("nuevo", { email: "Nuevo@Example.COM", emailVerified: true, name: "Nora Nueva" })
      .mutation(ensureUser, {});
    expect(out).toEqual({
      email: "nuevo@example.com",
      nombre: "Nora Nueva",
      estado: null,
      rolClave: null,
      rolNombre: null,
      permisos: [],
    });
    const row = (await f.snapshot()).users.find((u) => u.tokenIdentifier.endsWith("|nuevo"))!;
    expect(row).toMatchObject({ email: "nuevo@example.com", nombre: "Nora Nueva" });
  });

  it("is idempotent and refreshes email and name without duplicating the user", async () => {
    const f = await setup();
    const before = (await f.snapshot()).users.length;
    await f
      .asIdentity("nuevo", { email: "a@example.com", emailVerified: true, name: "A" })
      .mutation(ensureUser, {});
    await f
      .asIdentity("nuevo", { email: "B@example.com", emailVerified: true, name: "B" })
      .mutation(ensureUser, {});
    const users = (await f.snapshot()).users;
    expect(users).toHaveLength(before + 1);
    expect(users.find((u) => u.tokenIdentifier.endsWith("|nuevo"))).toMatchObject({
      email: "b@example.com",
      nombre: "B",
    });
  });

  it("an existing staff member gets their own role and permissions back", async () => {
    const f = await setup();
    const out = await f.as("cocina").mutation(ensureUser, {});
    expect(out).toMatchObject({
      email: "cocina@example.com",
      estado: "activa",
      rolClave: "cocina",
      rolNombre: "Cocina",
    });
    expect(out.permisos).toContain("orders.prepare");
  });

  it("without identity → UNAUTHENTICATED; identity without email → INVALID_INPUT", async () => {
    const f = await setup();
    const before = await f.snapshot();
    await expectError(f.t.mutation(ensureUser, {}), "UNAUTHENTICATED");
    await expectError(f.asIdentity("sin-mail", {}).mutation(ensureUser, {}), "INVALID_INPUT");
    expect(await f.snapshot()).toEqual(before);
  });
});

describe("E2/S16: invitation → activa only with a verified email", () => {
  it("verified email activates the invitation and assigns the user (case-insensitive)", async () => {
    const f = await setup();
    await invite(f, "nuevo@example.com", "cocina");
    const out = await f
      .asIdentity("nuevo", { email: "NUEVO@example.com", emailVerified: true, name: "N" })
      .mutation(ensureUser, {});
    expect(out).toMatchObject({ estado: "activa", rolClave: "cocina" });
    const user = (await f.snapshot()).users.find((u) => u.tokenIdentifier.endsWith("|nuevo"))!;
    const m = (await membershipsOf(f)).find((x) => x.userId === user._id)!;
    expect(m).toMatchObject({ estado: "activa", roleId: f.roles.cocina });
  });

  it("an unverified email (false or absent claim) never activates anything", async () => {
    const f = await setup();
    await invite(f, "nuevo@example.com");
    for (const emailVerified of [false, undefined]) {
      const before = await membershipsOf(f);
      const out = await f
        .asIdentity("nuevo", { email: "nuevo@example.com", emailVerified, name: "N" })
        .mutation(ensureUser, {});
      expect(out).toMatchObject({ estado: null, permisos: [] });
      expect(await membershipsOf(f)).toEqual(before);
    }
  });

  it("a redundant invitation is discarded: a user has one membership", async () => {
    const f = await setup();
    await invite(f, "mozo@example.com", "cocina");
    const before = await membershipsOf(f);
    const out = await f.as("mozo").mutation(ensureUser, {});
    expect(out).toMatchObject({ estado: "activa", rolClave: "mozo" });
    const after = await membershipsOf(f);
    expect(after).toHaveLength(before.length - 1);
    expect(after.filter((m) => m.userId === f.users.mozo)).toHaveLength(1);
    expect(after.some((m) => m.email === "mozo@example.com")).toBe(false);
  });

  it("an unverified email does not discard the invitation either", async () => {
    const f = await setup();
    await invite(f, "mozo@example.com", "cocina");
    const before = await membershipsOf(f);
    await f
      .asIdentity("mozo", { email: "mozo@example.com", emailVerified: false, name: "mozo" })
      .mutation(ensureUser, {});
    expect(await membershipsOf(f)).toEqual(before);
  });

  it("a deactivated member stays deactivated on sign-in (ensureUser does not reactivate)", async () => {
    const f = await setup();
    const before = await membershipsOf(f);
    const out = await f.as("desactivado").mutation(ensureUser, {});
    expect(out).toMatchObject({ estado: "desactivada", permisos: [] });
    expect(await membershipsOf(f)).toEqual(before);
  });

  it("an invitation seeded with a userId is not activated by email", async () => {
    const f = await setup();
    const id = await f.t.run((ctx) =>
      ctx.db.insert("memberships", {
        userId: f.users.sinMembresia,
        email: "otro@example.com",
        roleId: f.roles.mozo,
        permisosExtra: [],
        estado: "invitada",
      }),
    );
    await f.as("sinMembresia").mutation(ensureUser, {});
    const seeded = (await membershipsOf(f)).find((m) => m._id === id)!;
    expect(seeded.estado).toBe("invitada");
  });
});

describe("S16: the stored email changes only from a verified claim", () => {
  it("emailVerified false keeps the stored email (name still updates); true updates it", async () => {
    const f = await setup();
    await f
      .asIdentity("mozo", { email: "otro@example.com", emailVerified: false, name: "Nuevo Nombre" })
      .mutation(ensureUser, {});
    let row = (await f.snapshot()).users.find((u) => u.tokenIdentifier.endsWith("|mozo"))!;
    expect(row).toMatchObject({ email: "mozo@example.com", nombre: "Nuevo Nombre" });
    await f
      .asIdentity("mozo", { email: "otro@example.com", emailVerified: true, name: "Nuevo Nombre" })
      .mutation(ensureUser, {});
    row = (await f.snapshot()).users.find((u) => u.tokenIdentifier.endsWith("|mozo"))!;
    expect(row.email).toBe("otro@example.com");
  });
});
