// @vitest-environment edge-runtime
import { describe, expect, it } from "vitest";
import { makeFunctionReference } from "convex/server";
import type { Id } from "./_generated/dataModel";
import { MSG, expectRejectedUnchanged, setup } from "./_test/access.fixture";
import type { Fixture } from "./_test/access.fixture";
import { PRIVACY_POLICY_VERSION } from "./_lib/privacy";

/**
 * S1/S5/S7: every existing sensitive operation writes exactly one audit row, in the
 * same transaction, with actor, accion, entidad, antes and despues. Rejections write
 * none (L2: denials stay in the `access_denied` log, not in the ledger).
 */

const staff = (name: string) => makeFunctionReference<"mutation">(`staff:${name}`);
const roles = (name: string) => makeFunctionReference<"mutation">(`roles:${name}`);
const bootstrap = makeFunctionReference<"mutation">("bootstrap:bootstrapOwner");
const ensureUser = makeFunctionReference<"mutation">("users:ensureUser");
const register = makeFunctionReference<"mutation">("customers:register");
const requestDeletion = makeFunctionReference<"mutation">("customers:requestDeletion");

const rows = (f: Fixture) => f.t.run((ctx) => ctx.db.query("auditLog").collect());
const only = async (f: Fixture) => {
  const all = await rows(f);
  expect(all).toHaveLength(1);
  return all[0];
};
const membershipByEmail = (f: Fixture, email: string) =>
  f.t.run(async (ctx) =>
    ctx.db.query("memberships").withIndex("by_email", (q) => q.eq("email", email)).unique(),
  );
const invitation = (f: Fixture, email: string) =>
  f.t.run((ctx) =>
    ctx.db.insert("memberships", { email, roleId: f.roles.mozo, permisosExtra: [], estado: "invitada" }),
  );

describe("staff operations are audited", () => {
  it("staff:invite", async () => {
    const f = await setup();
    await f.as("gestor").mutation(staff("invite"), {
      email: "Nuevo@Example.com",
      roleId: f.roles.mozo,
      permisosExtra: ["orders.cancel"],
    });
    const created = (await membershipByEmail(f, "nuevo@example.com"))!;
    expect(await only(f)).toMatchObject({
      userId: f.users.gestor,
      accion: "staff.invite",
      entidad: "memberships",
      entidadId: created._id,
      antes: null,
      despues: { email: "nuevo@example.com", rolClave: "mozo", estado: "invitada", permisosExtra: ["orders.cancel"] },
    });
  });

  it("staff:changeRole", async () => {
    const f = await setup();
    await f.as("dueno").mutation(staff("changeRole"), { membershipId: f.memberships.mozo, roleId: f.roles.cocina });
    expect(await only(f)).toMatchObject({
      userId: f.users.dueno,
      accion: "staff.changeRole",
      entidad: "memberships",
      entidadId: f.memberships.mozo,
      antes: { rolClave: "mozo", estado: "activa" },
      despues: { rolClave: "cocina", estado: "activa" },
    });
  });

  it("staff:deactivate and staff:reactivate (one row each)", async () => {
    const f = await setup();
    await f.as("dueno").mutation(staff("deactivate"), { membershipId: f.memberships.mozo });
    await f.as("dueno").mutation(staff("reactivate"), { membershipId: f.memberships.desactivado });
    const all = await rows(f);
    expect(all).toHaveLength(2);
    expect(all[0]).toMatchObject({
      userId: f.users.dueno,
      accion: "staff.deactivate",
      entidadId: f.memberships.mozo,
      antes: { estado: "activa" },
      despues: { estado: "desactivada" },
    });
    expect(all[1]).toMatchObject({
      accion: "staff.reactivate",
      entidadId: f.memberships.desactivado,
      antes: { estado: "desactivada" },
      despues: { estado: "activa" },
    });
  });

  it("staff:revokeInvitation keeps the deleted invitation in antes", async () => {
    const f = await setup();
    const id = await invitation(f, "pendiente@example.com");
    await f.as("dueno").mutation(staff("revokeInvitation"), { membershipId: id });
    expect(await only(f)).toMatchObject({
      userId: f.users.dueno,
      accion: "staff.revokeInvitation",
      entidad: "memberships",
      entidadId: id,
      antes: { email: "pendiente@example.com", estado: "invitada", rolClave: "mozo" },
      despues: null,
    });
  });

  it("staff:setExtraPermissions", async () => {
    const f = await setup();
    await f.as("dueno").mutation(staff("setExtraPermissions"), {
      membershipId: f.memberships.mozo,
      permisos: ["orders.cancel", "orders.cancel"],
    });
    expect(await only(f)).toMatchObject({
      userId: f.users.dueno,
      accion: "staff.setExtraPermissions",
      entidadId: f.memberships.mozo,
      antes: { permisosExtra: [] },
      despues: { permisosExtra: ["orders.cancel"] },
    });
  });
});

describe("roles operations are audited", () => {
  it("roles:create and roles:update", async () => {
    const f = await setup();
    await f.as("dueno").mutation(roles("create"), { clave: "runner", nombre: "Runner", permisos: ["orders.read"] });
    const created = (await rows(f))[0];
    expect(created).toMatchObject({
      userId: f.users.dueno,
      accion: "roles.create",
      entidad: "roles",
      antes: null,
      despues: { clave: "runner", nombre: "Runner", permisos: ["orders.read"], sistema: false },
    });
    await f.as("dueno").mutation(roles("update"), { roleId: created.entidadId as Id<"roles">, nombre: "Corredor" });
    const all = await rows(f);
    expect(all).toHaveLength(2);
    expect(all[1]).toMatchObject({
      accion: "roles.update",
      entidad: "roles",
      entidadId: created.entidadId,
      antes: { nombre: "Runner", permisos: ["orders.read"] },
      despues: { nombre: "Corredor", permisos: ["orders.read"] },
    });
  });
});

describe("bootstrap and invitation activation are audited", () => {
  it("bootstrapOwner: system action (no actor), one row", async () => {
    const f = await setup();
    await f.t.run(async (ctx) => {
      for (const m of await ctx.db.query("memberships").collect()) await ctx.db.delete(m._id);
    });
    await f.t.mutation(bootstrap, { email: "Duena@Example.com" });
    const created = (await membershipByEmail(f, "duena@example.com"))!;
    const row = await only(f);
    expect(row).toMatchObject({
      accion: "bootstrap.owner",
      entidad: "memberships",
      entidadId: created._id,
      antes: null,
      despues: { email: "duena@example.com", rolClave: "dueno", estado: "invitada" },
    });
    expect(row.userId).toBeUndefined();
  });

  it("a rejected bootstrapOwner writes no row", async () => {
    const f = await setup();
    await expectRejectedUnchanged(f, () => f.t.mutation(bootstrap, { email: "otra@example.com" }), "INVALID_TRANSITION");
    await expectRejectedUnchanged(f, () => f.t.mutation(bootstrap, { email: "no-es-email" }), "INVALID_INPUT");
  });

  it("ensureUser: activating an invitation writes one row with the new user as actor", async () => {
    const f = await setup();
    const id = await invitation(f, "nueva@example.com");
    const session = f.asIdentity("nueva", { email: "nueva@example.com", emailVerified: true, name: "Nueva" });
    await session.mutation(ensureUser, {});
    const user = (await f.t.run((ctx) => ctx.db.query("users").withIndex("by_email", (q) => q.eq("email", "nueva@example.com")).unique()))!;
    expect(await only(f)).toMatchObject({
      userId: user._id,
      accion: "staff.activateInvitation",
      entidad: "memberships",
      entidadId: id,
      antes: { email: "nueva@example.com", estado: "invitada", userId: null },
      despues: { userId: user._id, estado: "activa", email: null },
    });
    // A later sign-in changes nothing: no second row.
    await session.mutation(ensureUser, {});
    expect(await rows(f)).toHaveLength(1);
  });

  it("ensureUser: discarding a redundant invitation writes one row with the signing-in user as actor", async () => {
    const f = await setup();
    const email = (await f.t.run((ctx) => ctx.db.get(f.users.mozo)))!.email;
    const id = await invitation(f, email);
    await f.as("mozo").mutation(ensureUser, {});
    expect(await membershipByEmail(f, email)).toBeNull();
    expect(await only(f)).toMatchObject({
      userId: f.users.mozo,
      accion: "staff.discardInvitation",
      entidad: "memberships",
      entidadId: id,
      antes: { email, estado: "invitada", userId: null, rolClave: "mozo" },
      despues: null,
    });
  });

  it("ensureUser: nothing to discard writes no row", async () => {
    const f = await setup();
    await f.as("mozo").mutation(ensureUser, {});
    expect(await rows(f)).toEqual([]);
  });

  it("signing in without an invitation, or with an unverified email, writes no row", async () => {
    const f = await setup();
    await invitation(f, "nueva@example.com");
    await f.asIdentity("otra", { email: "otra@example.com", emailVerified: true }).mutation(ensureUser, {});
    await f.asIdentity("nueva", { email: "nueva@example.com", emailVerified: false }).mutation(ensureUser, {});
    expect(await rows(f)).toEqual([]);
  });
});

describe("customer deletion is audited (without personal data)", () => {
  const signUp = async (f: Fixture, key: string) => {
    const client = f.asIdentity(key, { email: `${key}@cliente.com`, emailVerified: true, name: "Ana Pérez" });
    await client.mutation(ensureUser, {});
    await client.mutation(register, { nombre: "Ana Pérez", telefono: "+54 11 5555-1234", politicaVersion: PRIVACY_POLICY_VERSION });
    return client;
  };

  it("non-staff: one row for the anonymization and one for the users row deletion", async () => {
    const f = await setup();
    const ana = await signUp(f, "ana");
    const user = (await f.t.run((ctx) => ctx.db.query("users").withIndex("by_email", (q) => q.eq("email", "ana@cliente.com")).unique()))!;
    const customer = (await f.t.run((ctx) => ctx.db.query("customers").collect()))[0];
    expect(await ana.mutation(requestDeletion, {})).toEqual({ esPersonal: false });
    const all = await rows(f);
    expect(all).toHaveLength(2);
    expect(all.find((r) => r.accion === "customers.anonymize")).toMatchObject({
      entidad: "customers",
      entidadId: customer._id,
      antes: { anonimizado: false },
      despues: { anonimizado: true },
    });
    expect(all.find((r) => r.accion === "users.delete")).toMatchObject({
      entidad: "users",
      entidadId: user._id,
    });
    // The users row is gone: no dangling actor reference.
    for (const r of all) expect(r.userId).toBeUndefined();
    expect(JSON.stringify(all)).not.toMatch(/Ana|5555|cliente\.com/);
    // Idempotent retry: nothing to do, nothing to record.
    await ana.mutation(requestDeletion, {});
    expect(await rows(f)).toHaveLength(2);
  });

  it("staff member: only the anonymization is recorded, with the caller as actor", async () => {
    const f = await setup();
    const client = f.as("mozo");
    await client.mutation(register, { nombre: "Mozo Cliente", politicaVersion: PRIVACY_POLICY_VERSION });
    expect(await client.mutation(requestDeletion, {})).toEqual({ esPersonal: true });
    expect(await only(f)).toMatchObject({ userId: f.users.mozo, accion: "customers.anonymize", entidad: "customers" });
  });

  it("a caller with nothing to delete writes no row", async () => {
    const f = await setup();
    await f.asIdentity("nadie", { email: "nadie@cliente.com", emailVerified: true }).mutation(requestDeletion, {});
    expect(await rows(f)).toEqual([]);
  });
});

describe("rejected operations write no audit row", () => {
  it("permission, R3, validation, conflict and transition rejections leave the ledger untouched", async () => {
    const f = await setup();
    const dup = await invitation(f, "dup@example.com");
    const cases: [() => Promise<unknown>, string, string?][] = [
      [() => f.as("mozo").mutation(staff("invite"), { email: "x@example.com", roleId: f.roles.mozo }), "FORBIDDEN", MSG.noPermission],
      [() => f.as("gestor").mutation(staff("changeRole"), { membershipId: f.memberships.gestor, roleId: f.roles.mozo }), "FORBIDDEN", MSG.self],
      [() => f.as("gestor").mutation(staff("deactivate"), { membershipId: f.memberships.dueno }), "INVALID_TRANSITION", MSG.lastOwner],
      [() => f.as("dueno").mutation(staff("invite"), { email: "no-es-email", roleId: f.roles.mozo }), "INVALID_INPUT"],
      [() => f.as("dueno").mutation(staff("invite"), { email: "dup@example.com", roleId: f.roles.mozo }), "CONFLICT"],
      [() => f.as("dueno").mutation(staff("deactivate"), { membershipId: f.memberships.desactivado }), "INVALID_TRANSITION"],
      [() => f.as("dueno").mutation(staff("revokeInvitation"), { membershipId: f.memberships.mozo }), "INVALID_TRANSITION"],
      [() => f.as("dueno").mutation(staff("reactivate"), { membershipId: dup }), "INVALID_TRANSITION"],
      [() => f.as("dueno").mutation(staff("setExtraPermissions"), { membershipId: f.memberships.mozo, permisos: ["nope"] }), "INVALID_INPUT"],
      [() => f.as("dueno").mutation(roles("create"), { clave: "mozo", nombre: "Otro", permisos: [] }), "CONFLICT"],
      [() => f.as("dueno").mutation(roles("update"), { roleId: f.roles.dueno, nombre: "X" }), "FORBIDDEN", MSG.systemRole],
    ];
    for (const [call, code, message] of cases) await expectRejectedUnchanged(f, call, code, message);
    expect(await rows(f)).toEqual([]);
  });
});
