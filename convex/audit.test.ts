// @vitest-environment edge-runtime
import { describe, expect, it } from "vitest";
import { makeFunctionReference } from "convex/server";
import type { QueryCtx } from "./_generated/server";
import { audit } from "./_lib/audit";
import { AUDIT_ACCIONES, AUDIT_CATALOG, AUDIT_ENTIDADES } from "./_lib/auditCatalog";
import { scan, type ModuleMap } from "./_test/coverage.helper";
import { expectError, expectRejectedUnchanged, setup, testFn } from "./_test/access.fixture";
import type { Fixture } from "./_test/access.fixture";

type Row = {
  id: string;
  fecha: number;
  userId: string | null;
  actorNombre: string | null;
  accion: string;
  entidad: string;
  entidadId: string;
  antes: unknown;
  despues: unknown;
  motivo: string | null;
  autorizadoPorNombre: string | null;
};
type Page = { page: Row[]; isDone: boolean; continueCursor: string };
type ListArgs = {
  paginationOpts: { numItems: number; cursor: string | null };
  desde?: number;
  hasta?: number;
  userId?: string;
  accion?: string;
  entidad?: string;
};
const list = makeFunctionReference<"query", ListArgs, Page>("audit:list");
const actores = makeFunctionReference<"query", Record<string, never>, { userId: string; nombre: string }[]>(
  "audit:actores",
);
const first = { numItems: 100, cursor: null };

const auditRows = (f: Fixture) => f.t.run((ctx) => ctx.db.query("auditLog").collect());

describe("S9: closed catalog", () => {
  it("lists exactly the actions that exist today, each with its entity; only voids and cancellations need a motivo", () => {
    expect([...AUDIT_ACCIONES].sort()).toEqual(
      [
        "bootstrap.owner",
        "categories.delete",
        "configuracion.discountLimits",
        "configuracion.reservas",
        "configuracion.takeAway",
        "configuracion.takeAwayPausa",
        "configuracion.viandas",
        "customers.anonymize",
        "discounts.apply",
        "discounts.approve",
        "discounts.reject",
        "discounts.host",
        "discounts.void",
        "modifierOptions.priceChange",
        "orderItems.charge",
        "orderItems.void",
        "orders.accept",
        "orders.cancel",
        "payments.refund",
        "payments.register",
        "payments.void",
        "printDevices.configure",
        "printDevices.delete",
        "payments.revision",
        "payments.revisionResolve",
        "products.delete",
        "products.priceChange",
        "promos.activate",
        "promos.create",
        "promos.delete",
        "promos.expire",
        "promos.pause",
        "promos.resume",
        "promos.update",
        "reservations.arrive",
        "reservations.cancel",
        "reservations.create",
        "reservations.noShow",
        "roles.create",
        "roles.update",
        "salonSectors.configure",
        "salonSectors.delete",
        "staff.activateInvitation",
        "staff.changeRole",
        "staff.deactivate",
        "staff.discardInvitation",
        "staff.invite",
        "staff.reactivate",
        "staff.revokeInvitation",
        "staff.setExtraPermissions",
        "staff.setSectors",
        "tables.acceptAccess",
        "tables.close",
        "tables.configure",
        "tables.delete",
        "tables.linkReservation",
        "tables.open",
        "tables.rejectAccess",
        "tables.revokeAccess",
        "tables.unlinkReservation",
        "users.delete",
        "viandas.priceChange",
        "waiterDevices.configure",
        "ventaRapidaAtajos.delete",
        "waiterDevices.delete",
        "waiterRemotes.configure",
        "waiterRemotes.pair",
      ].sort(),
    );
    // pedidos-core R5: "se anulan con motivo y auditoría".
    // descuentos-puntuales R1: applying a discount also needs one.
    const conMotivo = ["discounts.apply", "orderItems.void", "orders.cancel", "payments.refund", "payments.revisionResolve", "payments.void"];
    for (const [accion, def] of Object.entries(AUDIT_CATALOG)) {
      expect(AUDIT_ENTIDADES).toContain(def.entidad);
      expect(def.motivoObligatorio, accion).toBe(conMotivo.includes(accion));
    }
  });

  it("an action outside the catalog is INVALID_INPUT and nothing changes", async () => {
    const f = await setup();
    const call = (accion: string, entidad: string) => () =>
      f.as("dueno").mutation(testFn.mutation("auditBogus"), { accion, entidad });
    await expectRejectedUnchanged(f, call("staff.explode", "roles"), "INVALID_INPUT");
    await expectRejectedUnchanged(f, call("toString", "roles"), "INVALID_INPUT");
    // A real action with an entity that is not its own.
    await expectRejectedUnchanged(f, call("roles.create", "memberships"), "INVALID_INPUT");
    await expectRejectedUnchanged(f, call("roles.create", "nope"), "INVALID_INPUT");
  });

  it("only a mutation ctx can audit (type-level)", () => {
    // @ts-expect-error a query ctx has no DatabaseWriter
    const fromQuery = (ctx: QueryCtx) => audit(ctx, { accion: "roles.create", entidad: "roles", id: "x", antes: null, despues: null });
    // @ts-expect-error the entity must be the one the action declares
    const wrongEntity = (ctx: { db: never }) => audit(ctx, { accion: "roles.create", entidad: "users", id: "x", antes: null, despues: null });
    expect(typeof fromQuery).toBe("function");
    expect(typeof wrongEntity).toBe("function");
  });

  it("the list rejects an accion or entidad outside the catalog", async () => {
    const f = await setup();
    // A value outside the validator is rejected by Convex before the handler runs.
    for (const extra of [{ accion: "staff.explode" }, { entidad: "nope" }]) {
      await expect(f.as("dueno").query(list, { paginationOpts: first, ...extra })).rejects.toThrow();
    }
  });
});

describe("S3/S7: audit() writes in the same transaction", () => {
  it("one row with actor from the resolved ctx, accion, entidad, id, antes, despues, and no secrets", async () => {
    const f = await setup();
    const before = Date.now();
    await f.as("dueno").mutation(testFn.mutation("auditThenOk"), { producto: "cerveza" });
    const rows = await auditRows(f);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      userId: f.users.dueno,
      accion: "roles.create",
      entidad: "roles",
      entidadId: "test",
      antes: null,
      despues: { producto: "cerveza", nested: { ok: 1 } },
    });
    expect(JSON.stringify(rows[0])).not.toMatch(/secreto|token/i);
    expect(rows[0].motivo).toBeUndefined();
    expect(rows[0].autorizadoPor).toBeUndefined();
    expect(rows[0].fecha).toBeGreaterThanOrEqual(before);
    expect(rows[0].fecha).toBeLessThanOrEqual(Date.now());
    const prices = await f.t.run((ctx) => ctx.db.query("prices").collect());
    expect(prices).toHaveLength(1);
  });

  it("S11: audited action that fails afterwards leaves neither the change nor the audit row", async () => {
    const f = await setup();
    await expectRejectedUnchanged(
      f,
      () => f.as("dueno").mutation(testFn.mutation("auditThenFail"), { producto: "cerveza" }),
      "CONFLICT",
    );
    expect(await auditRows(f)).toEqual([]);
    expect(await f.t.run((ctx) => ctx.db.query("prices").collect())).toEqual([]);
  });
});

describe("R3: mandatory motivo (test-only catalog)", () => {
  const run = (f: Fixture, args: { accion: string; motivo?: string; autorizadoPor?: string }) => () =>
    f.as("dueno").mutation(testFn.mutation("auditWithMotivo"), args);

  it("fails without motivo (missing or blank) and rolls everything back", async () => {
    const f = await setup();
    await expectRejectedUnchanged(f, run(f, { accion: "test.anulacion" }), "INVALID_INPUT");
    await expectRejectedUnchanged(f, run(f, { accion: "test.anulacion", motivo: "   " }), "INVALID_INPUT");
    await expectRejectedUnchanged(
      f,
      run(f, { accion: "test.anulacion", motivo: "x".repeat(501) }),
      "INVALID_INPUT",
    );
    await expectRejectedUnchanged(f, run(f, { accion: "test.inexistente" }), "INVALID_INPUT");
  });

  it("with motivo it is stored trimmed, with the authorizing user", async () => {
    const f = await setup();
    await run(f, { accion: "test.anulacion", motivo: "  error de carga  ", autorizadoPor: f.users.encargado })();
    const rows = await auditRows(f);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      accion: "test.anulacion",
      motivo: "error de carga",
      autorizadoPor: f.users.encargado,
      antes: { a: 1 },
      despues: null,
    });
  });

  it("an action without mandatory motivo works without it", async () => {
    const f = await setup();
    await run(f, { accion: "test.libre" })();
    const rows = await auditRows(f);
    expect(rows).toHaveLength(1);
    expect(rows[0].motivo).toBeUndefined();
  });

  it("autorizadoPor must be an existing user", async () => {
    const f = await setup();
    const ghost = await f.t.run(async (ctx) => {
      const id = await ctx.db.insert("users", { tokenIdentifier: "x|g", email: "g@example.com", nombre: "g" });
      await ctx.db.delete(id);
      return id;
    });
    await expectRejectedUnchanged(f, run(f, { accion: "test.libre", autorizadoPor: ghost }), "INVALID_INPUT");
  });
});

/** Seeds rows with chosen dates: pagination and filters need control over `fecha`. */
async function seed(f: Fixture) {
  const base = 1_000_000;
  const spec: [number, "dueno" | "gestor" | null, string, string][] = [
    [0, "dueno", "staff.invite", "memberships"],
    [1, "gestor", "staff.deactivate", "memberships"],
    [2, "dueno", "roles.create", "roles"],
    [3, null, "bootstrap.owner", "memberships"],
    [4, "gestor", "roles.update", "roles"],
    [5, "dueno", "staff.invite", "memberships"],
  ];
  await f.t.run(async (ctx) => {
    for (const [i, who, accion, entidad] of spec) {
      await ctx.db.insert("auditLog", {
        userId: who === null ? undefined : f.users[who],
        accion,
        entidad,
        entidadId: `e${i}`,
        antes: null,
        despues: { i },
        fecha: base + i,
        ...(i === 5 ? { autorizadoPor: f.users.encargado } : {}),
      });
    }
  });
  return base;
}
const ids = (p: Page) => p.page.map((r) => r.entidadId);

describe("S10/RF2/S12: audit:list", () => {
  it("dueno reads; mozo, encargado, cocina and a member without audit.read are rejected", async () => {
    const f = await setup();
    await seed(f);
    const page = await f.as("dueno").query(list, { paginationOpts: first });
    expect(ids(page)).toEqual(["e5", "e4", "e3", "e2", "e1", "e0"]);
    for (const key of ["mozo", "encargado", "cocina", "gestor"] as const) {
      await expectRejectedUnchanged(
        f,
        () => f.as(key).query(list, { paginationOpts: first }),
        "FORBIDDEN",
        "No tenés permiso para esto",
      );
    }
    await expectError(f.t.query(list, { paginationOpts: first }), "UNAUTHENTICATED");
    await expectError(f.as("desactivado").query(list, { paginationOpts: first }), "NOT_FOUND");
  });

  it("returns actor display names (null for system actions) and no tokens", async () => {
    const f = await setup();
    await seed(f);
    const page = await f.as("dueno").query(list, { paginationOpts: first });
    const byId = new Map(page.page.map((r) => [r.entidadId, r]));
    expect(byId.get("e0")).toMatchObject({ actorNombre: "dueno", userId: f.users.dueno, motivo: null });
    expect(byId.get("e1")?.actorNombre).toBe("gestor");
    expect(byId.get("e3")).toMatchObject({ actorNombre: null, userId: null });
    expect(byId.get("e5")?.autorizadoPorNombre).toBe("encargado");
    expect(JSON.stringify(page)).not.toMatch(/tokenIdentifier|clerk\.test\|/);
  });

  it("paginates: pages of 2, newest first, no repeats, until done", async () => {
    const f = await setup();
    await seed(f);
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    for (;;) {
      const p: Page = await f.as("dueno").query(list, { paginationOpts: { numItems: 2, cursor } });
      seen.push(...ids(p));
      pages++;
      if (p.isDone) break;
      cursor = p.continueCursor;
      expect(pages).toBeLessThan(10);
    }
    expect(seen).toEqual(["e5", "e4", "e3", "e2", "e1", "e0"]);
    expect(pages).toBe(3);
  });

  it("filters by fecha desde/hasta (inclusive)", async () => {
    const f = await setup();
    const base = await seed(f);
    const q = (extra: Partial<ListArgs>) => f.as("dueno").query(list, { paginationOpts: first, ...extra });
    expect(ids(await q({ desde: base + 2 }))).toEqual(["e5", "e4", "e3", "e2"]);
    expect(ids(await q({ hasta: base + 1 }))).toEqual(["e1", "e0"]);
    expect(ids(await q({ desde: base + 1, hasta: base + 3 }))).toEqual(["e3", "e2", "e1"]);
    await expectError(q({ desde: base + 3, hasta: base + 1 }), "INVALID_INPUT");
  });

  it("rejects non-finite desde/hasta with INVALID_INPUT", async () => {
    const f = await setup();
    await seed(f);
    for (const extra of [
      { desde: NaN },
      { hasta: NaN },
      { desde: Infinity },
      { hasta: Infinity },
      { desde: -Infinity },
      { hasta: -Infinity },
    ]) {
      await expectError(f.as("dueno").query(list, { paginationOpts: first, ...extra }), "INVALID_INPUT");
    }
  });

  it("a row whose actor user was deleted renders with a null name", async () => {
    const f = await setup();
    const ghost = await f.t.run(async (ctx) => {
      const id = await ctx.db.insert("users", { tokenIdentifier: "x|g", email: "g@example.com", nombre: "g" });
      await ctx.db.insert("auditLog", {
        userId: id,
        accion: "roles.create",
        entidad: "roles",
        entidadId: "r",
        antes: null,
        despues: null,
        fecha: 5,
        autorizadoPor: id,
      });
      await ctx.db.delete(id);
      return id;
    });
    const page = await f.as("dueno").query(list, { paginationOpts: first });
    expect(page.page).toHaveLength(1);
    expect(page.page[0]).toMatchObject({ userId: ghost, actorNombre: null, autorizadoPorNombre: null });
  });

  it("filters by usuario, acción and entidad, alone and combined", async () => {
    const f = await setup();
    const base = await seed(f);
    const q = (extra: Partial<ListArgs>) => f.as("dueno").query(list, { paginationOpts: first, ...extra });
    expect(ids(await q({ userId: f.users.dueno }))).toEqual(["e5", "e2", "e0"]);
    expect(ids(await q({ accion: "staff.invite" }))).toEqual(["e5", "e0"]);
    expect(ids(await q({ entidad: "roles" }))).toEqual(["e4", "e2"]);
    expect(ids(await q({ userId: f.users.gestor, entidad: "roles" }))).toEqual(["e4"]);
    expect(ids(await q({ userId: f.users.dueno, accion: "staff.invite", desde: base + 1 }))).toEqual(["e5"]);
    expect(ids(await q({ accion: "roles.create", entidad: "memberships" }))).toEqual([]);
    expect(ids(await q({ userId: f.users.dueno, accion: "staff.invite", entidad: "roles" }))).toEqual([]);
    // Filters keep paginating.
    const p = await f.as("dueno").query(list, { paginationOpts: { numItems: 1, cursor: null }, accion: "staff.invite" });
    expect(ids(p)).toEqual(["e5"]);
  });
});

describe("S4/S10: audit:actores", () => {
  it("dueno reads; mozo, encargado, cocina and gestor are rejected", async () => {
    const f = await setup();
    await expect(f.as("dueno").query(actores, {})).resolves.toBeDefined();
    for (const key of ["mozo", "encargado", "cocina", "gestor"] as const) {
      await expectRejectedUnchanged(
        f,
        () => f.as(key).query(actores, {}),
        "FORBIDDEN",
        "No tenés permiso para esto",
      );
    }
    await expectError(f.t.query(actores, {}), "UNAUTHENTICATED");
  });

  it("returns only userId and nombre, sorted by name, including deactivated members", async () => {
    const f = await setup();
    const res = await f.as("dueno").query(actores, {});
    expect(res.map((r) => r.nombre)).toEqual(["cocina", "desactivado", "dueno", "encargado", "gestor", "mozo"]);
    expect(res.find((r) => r.nombre === "desactivado")?.userId).toBe(f.users.desactivado);
    for (const r of res) expect(Object.keys(r).sort()).toEqual(["nombre", "userId"]);
    expect(res.some((r) => r.userId === f.users.sinMembresia)).toBe(false);
    expect(JSON.stringify(res)).not.toMatch(/@|token|clerk/i);
  });
});

/**
 * Every deployable module's source, same bundler rules as the coverage test: multi-dot
 * files (tests, helpers) are not deployed.
 */
const sources = import.meta.glob(["/convex/**/*.ts", "!/convex/**/*.*.*", "!/convex/_generated/**"], {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;
const deployable: ModuleMap = import.meta.glob<Record<string, unknown>>([
  "/convex/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}",
  "!/convex/**/*.*.*",
  "!/convex/_generated/**",
  "!/convex/**/schema.ts",
  "!/convex/**/schema.js",
]);

/** Files that may name the table: the schema, the helper (the only writer) and the reader. */
const MAY_NAME = ["/convex/schema.ts", "/convex/_lib/audit.ts", "/convex/audit.ts"];
const WRITER = "/convex/_lib/audit.ts";

/** R1: violations of "the table is insert-only, and only the helper inserts". */
function findAuditLogViolations(files: Record<string, string>): string[] {
  const bad: string[] = [];
  for (const [path, source] of Object.entries(files)) {
    const names = /auditLog/.test(source);
    if (names && !MAY_NAME.includes(path)) bad.push(`${path}: names auditLog`);
    if (MAY_NAME.includes(path) && path !== "/convex/schema.ts") {
      if (/\.(patch|replace|delete)\s*\(/.test(source)) bad.push(`${path}: patch/replace/delete`);
      if (/\b(patch|replace|delete)\s*\(\s*["']auditLog/.test(source)) bad.push(`${path}: writes by table`);
    }
    if (path !== WRITER && /insert\s*\(\s*["']auditLog["']/.test(source)) bad.push(`${path}: inserts outside the helper`);
  }
  return bad.sort();
}

describe("R1/S6/S11: no function edits or deletes audit records", () => {
  it("the only deployed functions of the audit module are audit:actores and audit:list, both queries", async () => {
    const names = (await scan(deployable)).filter((r) => /^(_lib\/)?audit[A-Za-z]*:/.test(r.name));
    expect(names.map((r) => r.name).sort()).toEqual(["audit:actores", "audit:list"]);
    for (const n of names) expect((n.value as { isQuery?: boolean }).isQuery).toBe(true);
  });

  it("no registered mutation, internal or public, names an audit edit or delete", async () => {
    const found = await scan(deployable);
    expect(found.map((r) => r.name).filter((n) => /audit/i.test(n) && n !== "audit:list" && n !== "audit:actores")).toEqual([]);
    // Real modules were scanned (guards against an empty glob).
    expect(found.map((r) => r.name)).toEqual(expect.arrayContaining(["audit:list", "staff:invite"]));
  });

  it("the source of every deployable module has no auditLog write other than the helper's insert", () => {
    expect(Object.keys(sources)).toEqual(expect.arrayContaining([WRITER, "/convex/audit.ts", "/convex/staff.ts"]));
    expect(findAuditLogViolations(sources)).toEqual([]);
  });

  it("the source scan detects an edit, a delete and a stray insert (so it is not vacuous)", () => {
    expect(
      findAuditLogViolations({
        "/convex/evil.ts": 'await ctx.db.patch(row._id, {}); // auditLog',
        "/convex/_lib/audit.ts": "await ctx.db.delete(id);",
        "/convex/audit.ts": 'await ctx.db.insert("auditLog", {})',
      }),
    ).toEqual([
      "/convex/_lib/audit.ts: patch/replace/delete",
      "/convex/audit.ts: inserts outside the helper",
      "/convex/evil.ts: names auditLog",
    ]);
  });
});
