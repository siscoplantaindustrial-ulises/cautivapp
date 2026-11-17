// @vitest-environment edge-runtime
import { describe, expect, it } from "vitest";
import { makeFunctionReference } from "convex/server";
import { expectError, setup } from "./_test/access.fixture";
import type { Fixture } from "./_test/access.fixture";
import { PRIVACY_POLICY_VERSION } from "./_lib/privacy";

type Own = {
  nombre: string;
  telefono: string | null;
  email: string | null;
  consentimiento: { version: string; fecha: number };
};
type RegisterArgs = { nombre: string; telefono?: string; politicaVersion: string };
type UpdateArgs = { nombre?: string; telefono?: string; email?: string };
const ref = {
  ensureUser: makeFunctionReference<"mutation", Record<string, never>, unknown>("users:ensureUser"),
  register: makeFunctionReference<"mutation", RegisterArgs, Own>("customers:register"),
  me: makeFunctionReference<"query", Record<string, never>, Own | null>("customers:me"),
  update: makeFunctionReference<"mutation", UpdateArgs, Own>("customers:update"),
  requestDeletion: makeFunctionReference<"mutation", Record<string, never>, { esPersonal: boolean }>(
    "customers:requestDeletion",
  ),
  currentPolicy: makeFunctionReference<"query", Record<string, never>, { version: string }>(
    "customers:currentPolicy",
  ),
  staffList: makeFunctionReference<"query", Record<string, never>, unknown>("staff:list"),
};

/** A signed-in Clerk user that ran `ensureUser`, not yet registered as customer. */
async function signIn(f: Fixture, key: string, name = key) {
  const client = f.asIdentity(key, { email: `${key}@Cliente.com`, emailVerified: true, name });
  await client.mutation(ref.ensureUser, {});
  return client;
}
const ok = { nombre: "Ana Pérez", telefono: "+54 11 5555-1234", politicaVersion: PRIVACY_POLICY_VERSION };
const customers = (f: Fixture) => f.t.run((ctx) => ctx.db.query("customers").collect());
const world = (f: Fixture) =>
  f.t.run(async (ctx) => ({
    customers: await ctx.db.query("customers").collect(),
    users: await ctx.db.query("users").collect(),
    memberships: await ctx.db.query("memberships").collect(),
    payments: await ctx.db.query("testPayments").collect(),
    audit: await ctx.db.query("testAudit").collect(),
  }));
async function rejectedUnchanged(f: Fixture, p: Promise<unknown>, code: string, message?: string) {
  const before = await world(f);
  await expectError(p, code, message);
  expect(await world(f)).toEqual(before);
}

describe("R6: política de privacidad vigente", () => {
  it("exposes the current policy version publicly (a constant, no legal text)", async () => {
    const f = await setup();
    expect(await f.t.query(ref.currentPolicy, {})).toEqual({ version: PRIVACY_POLICY_VERSION });
    expect(PRIVACY_POLICY_VERSION).not.toBe("");
  });

  it("registers with consent: stores accepted version and date, email from the identity", async () => {
    const f = await setup();
    const ana = await signIn(f, "ana");
    const before = Date.now();
    const out = await ana.mutation(ref.register, ok);
    const [row] = await customers(f);
    expect(out).toEqual({
      nombre: "Ana Pérez",
      telefono: "+54 11 5555-1234",
      email: "ana@cliente.com",
      consentimiento: { version: PRIVACY_POLICY_VERSION, fecha: row.consentimiento.fecha },
    });
    expect(row.consentimiento.version).toBe(PRIVACY_POLICY_VERSION);
    expect(row.consentimiento.fecha).toBeGreaterThanOrEqual(before);
    expect(row.consentimiento.fecha).toBeLessThanOrEqual(Date.now());
    expect(row.anonimizadoEn).toBeUndefined();
    expect(JSON.stringify(out)).not.toMatch(/"_id"|userId|tokenIdentifier/);
  });

  it.each([
    ["an outdated version", "v0-vieja"],
    ["a future version", "v999"],
    ["an empty version", ""],
  ])("rejects %s with INVALID_INPUT and stores nothing", async (_n, politicaVersion) => {
    const f = await setup();
    const ana = await signIn(f, "ana");
    await rejectedUnchanged(f, ana.mutation(ref.register, { ...ok, politicaVersion }), "INVALID_INPUT");
    expect(await customers(f)).toEqual([]);
  });

  it("rejects registering without the policy argument at all (validator), nothing stored", async () => {
    const f = await setup();
    const ana = await signIn(f, "ana");
    const bad = ana.mutation(ref.register, { nombre: "Ana" } as unknown as RegisterArgs);
    await expect(bad).rejects.toThrow();
    expect(await customers(f)).toEqual([]);
  });

  it.each([
    ["empty nombre", { nombre: "   " }],
    ["too long nombre", { nombre: "x".repeat(101) }],
    ["telefono with letters", { telefono: "abc" }],
    ["too short telefono", { telefono: "12" }],
  ])("rejects %s with INVALID_INPUT, unchanged", async (_n, patch) => {
    const f = await setup();
    const ana = await signIn(f, "ana");
    await rejectedUnchanged(f, ana.mutation(ref.register, { ...ok, ...patch }), "INVALID_INPUT");
  });

  it("registering twice is CONFLICT and leaves the first profile untouched", async () => {
    const f = await setup();
    const ana = await signIn(f, "ana");
    await ana.mutation(ref.register, ok);
    await rejectedUnchanged(f, ana.mutation(ref.register, { ...ok, nombre: "Otra" }), "CONFLICT");
  });

  it("without a session: UNAUTHENTICATED; signed in but never ensureUser: NOT_FOUND", async () => {
    const f = await setup();
    await rejectedUnchanged(f, f.t.mutation(ref.register, ok), "UNAUTHENTICATED");
    await expectError(f.t.query(ref.me, {}), "UNAUTHENTICATED");
    await rejectedUnchanged(
      f,
      f.asIdentity("fantasma", { email: "f@x.com", emailVerified: true }).mutation(ref.register, ok),
      "NOT_FOUND",
    );
  });

  it("staff and customer are independent: a mozo registers and keeps the membership", async () => {
    const f = await setup();
    const before = (await world(f)).memberships;
    await f.as("mozo").mutation(ref.register, ok);
    const after = await world(f);
    expect(after.customers).toHaveLength(1);
    expect(after.memberships).toEqual(before);
  });
});

describe("RF3: ver y corregir los propios datos", () => {
  it("me is null before registering and returns only the own data after", async () => {
    const f = await setup();
    const ana = await signIn(f, "ana");
    expect(await ana.query(ref.me, {})).toBeNull();
    await ana.mutation(ref.register, ok);
    expect(await ana.query(ref.me, {})).toMatchObject({ nombre: "Ana Pérez", email: "ana@cliente.com" });
  });

  it("corrects nombre, telefono and email (normalized); consent is untouched", async () => {
    const f = await setup();
    const ana = await signIn(f, "ana");
    await ana.mutation(ref.register, ok);
    const [before] = await customers(f);
    const out = await ana.mutation(ref.update, {
      nombre: "  Ana María ",
      telefono: "011 4444-0000",
      email: "Ana.Maria@Mail.com",
    });
    expect(out).toMatchObject({ nombre: "Ana María", telefono: "011 4444-0000", email: "ana.maria@mail.com" });
    const [after] = await customers(f);
    expect(after.consentimiento).toEqual(before.consentimiento);
    expect(after.userId).toBe(before.userId);
    expect(after.actualizadoEn).toBeGreaterThanOrEqual(before.actualizadoEn);
  });

  it.each([
    ["no fields", {}],
    ["blank nombre", { nombre: " " }],
    ["bad email", { email: "no-es-email" }],
    ["bad telefono", { telefono: "hola" }],
  ])("rejects %s with INVALID_INPUT, data unchanged", async (_n, args) => {
    const f = await setup();
    const ana = await signIn(f, "ana");
    await ana.mutation(ref.register, ok);
    await rejectedUnchanged(f, ana.mutation(ref.update, args), "INVALID_INPUT");
  });

  it("a customer cannot read or modify another customer (no id to pass; own row only)", async () => {
    const f = await setup();
    const ana = await signIn(f, "ana");
    const beto = await signIn(f, "beto", "Beto");
    await ana.mutation(ref.register, ok);
    await beto.mutation(ref.register, { nombre: "Beto", politicaVersion: PRIVACY_POLICY_VERSION });
    const [anaRow, betoRow] = await customers(f);
    await ana.mutation(ref.update, { nombre: "Ana Nueva" });
    await ana.mutation(ref.requestDeletion, {});
    expect(await beto.query(ref.me, {})).toMatchObject({ nombre: "Beto" });
    expect((await customers(f)).find((c) => c._id === betoRow._id)).toEqual(betoRow);
    expect((await customers(f)).find((c) => c._id === anaRow._id)?.nombre).not.toBe("Beto");
    // Extra arguments (an id) are rejected by the validator: there is no way to aim elsewhere.
    await expect(
      beto.mutation(ref.update, { nombre: "Hack", customerId: betoRow._id } as unknown as UpdateArgs),
    ).rejects.toThrow();
  });
});

describe("staff are not customers and customers are not staff", () => {
  it.each(["mozo", "encargado", "cocina", "dueno", "gestor"] as const)(
    "%s without a customer profile sees no customer data: me null, update/delete NOT_FOUND, unchanged",
    async (key) => {
      const f = await setup();
      const ana = await signIn(f, "ana");
      await ana.mutation(ref.register, ok);
      expect(await f.as(key).query(ref.me, {})).toBeNull();
      await rejectedUnchanged(f, f.as(key).mutation(ref.update, { nombre: "Hack" }), "NOT_FOUND");
      const before = await world(f);
      // Idempotent: no customer to anonymize, the staff member and their membership stay.
      expect(await f.as(key).mutation(ref.requestDeletion, {})).toEqual({ esPersonal: true });
      expect(await world(f)).toEqual(before);
    },
  );

  it("a customer without membership cannot call staff functions (NOT_FOUND)", async () => {
    const f = await setup();
    const ana = await signIn(f, "ana");
    await ana.mutation(ref.register, ok);
    await expectError(ana.query(ref.staffList, {}), "NOT_FOUND");
  });

  it("a mozo who is also a customer still lacks users.manage (FORBIDDEN)", async () => {
    const f = await setup();
    await f.as("mozo").mutation(ref.register, ok);
    await expectError(f.as("mozo").query(ref.staffList, {}), "FORBIDDEN", "No tenés permiso para esto");
  });

  it("a deactivated staff member can still use their own customer profile", async () => {
    const f = await setup();
    await f.as("desactivado").mutation(ref.register, ok);
    expect(await f.as("desactivado").query(ref.me, {})).toMatchObject({ nombre: "Ana Pérez" });
  });
});

describe("R7 / S19.5: pedir la eliminación anonimiza y conserva pagos y auditoría", () => {
  async function withHistory() {
    const f = await setup();
    const ana = await signIn(f, "ana");
    const beto = await signIn(f, "beto", "Beto");
    await ana.mutation(ref.register, ok);
    await beto.mutation(ref.register, { nombre: "Beto", politicaVersion: PRIVACY_POLICY_VERSION });
    const [anaRow, betoRow] = await customers(f);
    await f.t.run(async (ctx) => {
      await ctx.db.insert("testPayments", { customerId: anaRow._id, monto: 150000 });
      await ctx.db.insert("testPayments", { customerId: anaRow._id, monto: 2500 });
      await ctx.db.insert("testPayments", { customerId: betoRow._id, monto: 999 });
      await ctx.db.insert("testAudit", { customerId: anaRow._id, accion: "pago" });
    });
    return { f, ana, beto, anaRow, betoRow };
  }

  it("blanks personal fields, keeps the row, the consent and every payment and audit reference", async () => {
    const { f, ana, anaRow } = await withHistory();
    const before = await world(f);
    expect(await ana.mutation(ref.requestDeletion, {})).toEqual({ esPersonal: false });
    const after = await world(f);
    const row = after.customers.find((c) => c._id === anaRow._id)!;
    expect(row.nombre).toBe("Cliente anonimizado");
    expect(row.telefono).toBeUndefined();
    expect(row.email).toBeUndefined();
    expect(row.userId).toBeUndefined();
    expect(row.anonimizadoEn).toBeTypeOf("number");
    expect(row.consentimiento).toEqual(anaRow.consentimiento);
    expect(JSON.stringify(row)).not.toMatch(/Ana|Pérez|5555|cliente\.com/i);
    expect(after.payments).toEqual(before.payments);
    expect(after.audit).toEqual(before.audit);
    expect(after.payments.filter((p) => p.customerId === anaRow._id)).toHaveLength(2);
    expect(after.memberships).toEqual(before.memberships);
  });

  it("does not touch any other customer", async () => {
    const { f, ana, betoRow } = await withHistory();
    await ana.mutation(ref.requestDeletion, {});
    expect((await customers(f)).find((c) => c._id === betoRow._id)).toEqual(betoRow);
  });

  it("afterwards the old profile is unreachable: me, update and delete NOT_FOUND (no users row), unchanged", async () => {
    const { f, ana } = await withHistory();
    await ana.mutation(ref.requestDeletion, {});
    await rejectedUnchanged(f, ana.query(ref.me, {}), "NOT_FOUND");
    await rejectedUnchanged(f, ana.mutation(ref.update, { nombre: "Ana" }), "NOT_FOUND");
    // requestDeletion is identity-level: it answers (nothing left to do) instead of NOT_FOUND.
    const before = await world(f);
    expect(await ana.mutation(ref.requestDeletion, {})).toEqual({ esPersonal: false });
    expect(await world(f)).toEqual(before);
  });

  it("signing in again and registering creates a fresh profile; the anonymized one stays as is", async () => {
    const { f, ana, anaRow } = await withHistory();
    await ana.mutation(ref.requestDeletion, {});
    const anonymized = (await customers(f)).find((c) => c._id === anaRow._id)!;
    await ana.mutation(ref.ensureUser, {});
    expect((await world(f)).users.some((u) => u.email === "ana@cliente.com")).toBe(true);
    expect(await ana.query(ref.me, {})).toBeNull();
    await ana.mutation(ref.register, { nombre: "Ana Otra Vez", politicaVersion: PRIVACY_POLICY_VERSION });
    const all = await customers(f);
    expect(all).toHaveLength(3);
    expect(all.find((c) => c._id === anaRow._id)).toEqual(anonymized);
    expect(await ana.query(ref.me, {})).toMatchObject({ nombre: "Ana Otra Vez", telefono: null });
    const payments = (await world(f)).payments.filter((p) => p.customerId === anaRow._id);
    expect(payments).toHaveLength(2);
  });
});

describe("R7 / S7 (L6): la baja borra también la fila de users salvo que sea personal", () => {
  const userRows = async (f: Fixture, key: string) =>
    (await world(f)).users.filter((u) => u.email.startsWith(`${key}@`));

  async function withHistory() {
    const f = await setup();
    const ana = await signIn(f, "ana");
    await ana.mutation(ref.register, ok);
    const [anaRow] = await customers(f);
    await f.t.run(async (ctx) => {
      await ctx.db.insert("testPayments", { customerId: anaRow._id, monto: 150000 });
      await ctx.db.insert("testAudit", { customerId: anaRow._id, accion: "pago" });
    });
    return { f, ana, anaRow };
  }

  it("a non-staff customer: users row deleted, customer anonymized, payments and audit intact, esPersonal false", async () => {
    const { f, ana, anaRow } = await withHistory();
    const before = await world(f);
    expect(await userRows(f, "ana")).toHaveLength(1);
    expect(await ana.mutation(ref.requestDeletion, {})).toEqual({ esPersonal: false });
    const after = await world(f);
    expect(await userRows(f, "ana")).toEqual([]);
    expect(after.users).toHaveLength(before.users.length - 1);
    const row = after.customers.find((c) => c._id === anaRow._id)!;
    expect(row.nombre).toBe("Cliente anonimizado");
    expect(row.userId).toBeUndefined();
    expect(after.payments).toEqual(before.payments);
    expect(after.audit).toEqual(before.audit);
    expect(after.memberships).toEqual(before.memberships);
  });

  it("deletes nothing but the caller's row: other users and customers stay", async () => {
    const { f, ana } = await withHistory();
    const beto = await signIn(f, "beto");
    await beto.mutation(ref.register, { nombre: "Beto", politicaVersion: PRIVACY_POLICY_VERSION });
    const before = await world(f);
    await ana.mutation(ref.requestDeletion, {});
    const after = await world(f);
    expect(after.users).toEqual(before.users.filter((u) => !u.email.startsWith("ana@")));
    expect(after.customers.filter((c) => c.nombre === "Beto")).toEqual(
      before.customers.filter((c) => c.nombre === "Beto"),
    );
  });

  it.each(["mozo", "encargado", "cocina", "dueno", "desactivado"] as const)(
    "staff (%s) who is also a customer keeps the users row and the membership; only the customer is anonymized",
    async (key) => {
      const f = await setup();
      await f.as(key).mutation(ref.register, ok);
      const before = await world(f);
      expect(await f.as(key).mutation(ref.requestDeletion, {})).toEqual({ esPersonal: true });
      const after = await world(f);
      expect(after.users).toEqual(before.users);
      expect(after.memberships).toEqual(before.memberships);
      expect(after.customers.filter((c) => c.nombre === "Cliente anonimizado")).toHaveLength(1);
      expect(await f.as(key).query(ref.me, {})).toBeNull();
    },
  );

  const inviteByEmail = async (
    f: Fixture,
    email: string,
    estado: "invitada" | "activa" | "desactivada" = "invitada",
  ) => {
    const roleId = (await world(f)).memberships[0].roleId;
    await f.t.run((ctx) => ctx.db.insert("memberships", { roleId, permisosExtra: [], estado, email }));
  };

  it("staff invited by email only, with a users row (never activated): esPersonal true, everything kept", async () => {
    const { f, ana } = await withHistory();
    await inviteByEmail(f, "ana@cliente.com");
    const before = await world(f);
    expect(await ana.mutation(ref.requestDeletion, {})).toEqual({ esPersonal: true });
    const after = await world(f);
    expect(after.memberships).toEqual(before.memberships);
    expect(after.users).toEqual(before.users);
    expect(after.payments).toEqual(before.payments);
    expect(after.customers.find((c) => c.nombre === "Cliente anonimizado")).toBeDefined();
  });

  it("staff invited by email only, with NO users row (never ran ensureUser): esPersonal true, no NOT_FOUND, nothing changes", async () => {
    const f = await setup();
    await inviteByEmail(f, "nuevo@staff.com");
    const nuevo = f.asIdentity("nuevo", { email: "Nuevo@Staff.com", emailVerified: true });
    const before = await world(f);
    expect(await nuevo.mutation(ref.requestDeletion, {})).toEqual({ esPersonal: true });
    expect(await world(f)).toEqual(before);
  });

  it.each(["activa", "desactivada"] as const)(
    "a %s membership by email for the identity email counts as staff even with no users row",
    async (estado) => {
      const f = await setup();
      await inviteByEmail(f, "nuevo@staff.com", estado);
      const before = await world(f);
      const nuevo = f.asIdentity("nuevo", { email: "nuevo@staff.com", emailVerified: true });
      expect(await nuevo.mutation(ref.requestDeletion, {})).toEqual({ esPersonal: true });
      expect(await world(f)).toEqual(before);
    },
  );

  it("staff whose users row sits under a different token but the same email: esPersonal true, all rows kept", async () => {
    const f = await setup();
    const before = await world(f);
    const otro = f.asIdentity("otro-token", { email: "MOZO@example.com", emailVerified: true });
    expect(await otro.mutation(ref.requestDeletion, {})).toEqual({ esPersonal: true });
    expect(await world(f)).toEqual(before);
  });

  it("the caller's own users row (other token) is kept when the email matches staff", async () => {
    const f = await setup();
    const otro = f.asIdentity("otro-token", { email: "mozo@example.com", emailVerified: true });
    await otro.mutation(ref.ensureUser, {});
    const before = await world(f);
    expect(await otro.mutation(ref.requestDeletion, {})).toEqual({ esPersonal: true });
    expect(await world(f)).toEqual(before);
  });

  it("a plain customer with no staff trace and no users row: esPersonal false, nothing to do", async () => {
    const f = await setup();
    const before = await world(f);
    const nadie = f.asIdentity("nadie", { email: "nadie@cliente.com", emailVerified: true });
    expect(await nadie.mutation(ref.requestDeletion, {})).toEqual({ esPersonal: false });
    expect(await world(f)).toEqual(before);
  });

  it("a signed-in user with no customer profile and no membership: the users row is deleted", async () => {
    const f = await setup();
    const ana = await signIn(f, "ana");
    expect(await ana.mutation(ref.requestDeletion, {})).toEqual({ esPersonal: false });
    expect(await userRows(f, "ana")).toEqual([]);
  });

  it("retry: staff can call it again with the same answer and no change", async () => {
    const f = await setup();
    await f.as("mozo").mutation(ref.register, ok);
    await f.as("mozo").mutation(ref.requestDeletion, {});
    const before = await world(f);
    expect(await f.as("mozo").mutation(ref.requestDeletion, {})).toEqual({ esPersonal: true });
    expect(await world(f)).toEqual(before);
  });

  it("retry: a non-staff second call answers esPersonal false again, no error, nothing changes", async () => {
    const { f, ana } = await withHistory();
    expect(await ana.mutation(ref.requestDeletion, {})).toEqual({ esPersonal: false });
    const before = await world(f);
    expect(await ana.mutation(ref.requestDeletion, {})).toEqual({ esPersonal: false });
    expect(await world(f)).toEqual(before);
  });

  it("without a session: UNAUTHENTICATED and nothing changes", async () => {
    const { f } = await withHistory();
    await rejectedUnchanged(f, f.t.mutation(ref.requestDeletion, {}), "UNAUTHENTICATED");
  });
});
