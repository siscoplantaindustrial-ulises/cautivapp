// @vitest-environment edge-runtime
import { describe, expect, it } from "vitest";
import { makeFunctionReference } from "convex/server";
import { PERMISSIONS } from "./_lib/catalog";
import { MSG, expectRejectedUnchanged, setup } from "./_test/access.fixture";

const create = makeFunctionReference<"mutation">("roles:create");
const update = makeFunctionReference<"mutation">("roles:update");
const list = makeFunctionReference<"query">("roles:list");
const me = makeFunctionReference<"query">("users:me");

type RoleRow = { roleId: string; clave: string; nombre: string; permisos: string[]; sistema: boolean };

describe("roles:list", () => {
  it("returns the four default roles with their permissions", async () => {
    const f = await setup();
    const rows = (await f.as("dueno").query(list, {})) as RoleRow[];
    expect(rows.map((r) => r.clave).sort()).toEqual(["cocina", "dueno", "encargado", "mozo"]);
    expect(rows.find((r) => r.clave === "dueno")).toMatchObject({ sistema: true });
    expect(rows.find((r) => r.clave === "dueno")!.permisos).toHaveLength(PERMISSIONS.length);
  });
});

describe("roles:create (S15, R3)", () => {
  it("creates a role with deduplicated permissions", async () => {
    const f = await setup();
    await f.as("dueno").mutation(create, { clave: "barista", nombre: " Barista ", permisos: ["orders.read", "orders.read"] });
    const row = (await f.snapshot()).roles.find((r) => r.clave === "barista")!;
    expect(row).toMatchObject({ nombre: "Barista", permisos: ["orders.read"], sistema: false });
  });

  it("name uniqueness ignores case and collapses whitespace, but not the letter s", async () => {
    const f = await setup();
    const d = f.as("dueno");
    await d.mutation(create, { clave: "casa", nombre: "Casa", permisos: [] });
    await d.mutation(create, { clave: "cassa", nombre: "Cassa", permisos: [] });
    await d.mutation(create, { clave: "extra", nombre: "Mozo extra", permisos: [] });
    await expectRejectedUnchanged(f, d.mutation(create, { clave: "extra2", nombre: "Mozo  extra", permisos: [] }), "CONFLICT", "Ya existe un rol con ese nombre.");
  });

  it("INVALID_INPUT: key format, empty name, permission outside the catalog", async () => {
    const f = await setup();
    const d = f.as("dueno");
    await expectRejectedUnchanged(f, d.mutation(create, { clave: "Con Espacios", nombre: "X", permisos: [] }), "INVALID_INPUT");
    await expectRejectedUnchanged(f, d.mutation(create, { clave: "ok", nombre: "  ", permisos: [] }), "INVALID_INPUT");
    await expectRejectedUnchanged(f, d.mutation(create, { clave: "ok", nombre: "Ok", permisos: ["nope"] }), "INVALID_INPUT");
  });

  it("CONFLICT: the key already exists (including the system role)", async () => {
    const f = await setup();
    await expectRejectedUnchanged(f, f.as("dueno").mutation(create, { clave: "mozo", nombre: "Otro", permisos: [] }), "CONFLICT");
    await expectRejectedUnchanged(f, f.as("dueno").mutation(create, { clave: "dueno", nombre: "Otro", permisos: [] }), "CONFLICT");
  });

  it("R3 rule 1: a gestor cannot create a role with permissions it lacks", async () => {
    const f = await setup();
    await expectRejectedUnchanged(f, f.as("gestor").mutation(create, { clave: "super", nombre: "Super", permisos: ["settings.manage"] }), "FORBIDDEN", MSG.grant);
    await f.as("gestor").mutation(create, { clave: "ayuda", nombre: "Ayuda", permisos: ["orders.read", "users.manage"] });
    expect((await f.snapshot()).roles.some((r) => r.clave === "ayuda")).toBe(true);
  });
});

describe("roles:update (E6, R3)", () => {
  it("the dueno role is a system role and cannot be edited, not even by the dueno", async () => {
    const f = await setup();
    await expectRejectedUnchanged(f, f.as("dueno").mutation(update, { roleId: f.roles.dueno, nombre: "Jefe" }), "FORBIDDEN", MSG.systemRole);
    await expectRejectedUnchanged(f, f.as("dueno").mutation(update, { roleId: f.roles.dueno, permisos: [] }), "FORBIDDEN", MSG.systemRole);
  });

  it("the dueno edits a role and members see the new effective permissions", async () => {
    const f = await setup();
    await f.as("dueno").mutation(update, { roleId: f.roles.cocina, nombre: "Cocineros", permisos: ["orders.read", "reports.read"] });
    const row = (await f.snapshot()).roles.find((r) => r.clave === "cocina")!;
    expect(row).toMatchObject({ nombre: "Cocineros", permisos: ["orders.read", "reports.read"] });
    const out = (await f.as("cocina").query(me, {})) as { permisos: string[] };
    expect([...out.permisos].sort()).toEqual(["orders.read", "reports.read"]);
  });

  it("R3 rule 3: a gestor cannot edit a role whose holder has extra permissions the gestor lacks", async () => {
    const f = await setup();
    await f.t.run((ctx) => ctx.db.patch(f.memberships.cocina, { permisosExtra: ["settings.manage"] }));
    await expectRejectedUnchanged(f, f.as("gestor").mutation(update, { roleId: f.roles.cocina, nombre: "Otro" }), "FORBIDDEN", MSG.higher);
  });

  it("R3 rule 3: holders in any estado count (desactivada can be reactivated)", async () => {
    const f = await setup();
    await f.t.run(async (ctx) => {
      await ctx.db.patch(f.memberships.cocina, { permisosExtra: ["settings.manage"], estado: "desactivada" });
    });
    await expectRejectedUnchanged(f, f.as("gestor").mutation(update, { roleId: f.roles.cocina, nombre: "Otro" }), "FORBIDDEN", MSG.higher);
  });

  it("INVALID_INPUT: nothing to update, bad name, permission outside the catalog; NOT_FOUND missing role", async () => {
    const f = await setup();
    const d = f.as("dueno");
    await expectRejectedUnchanged(f, d.mutation(update, { roleId: f.roles.mozo }), "INVALID_INPUT");
    await expectRejectedUnchanged(f, d.mutation(update, { roleId: f.roles.mozo, nombre: "" }), "INVALID_INPUT");
    await expectRejectedUnchanged(f, d.mutation(update, { roleId: f.roles.mozo, permisos: ["nope"] }), "INVALID_INPUT");
    const gone = await f.t.run(async (ctx) => {
      const id = await ctx.db.insert("roles", { clave: "tmp", nombre: "Tmp", permisos: [], sistema: false });
      await ctx.db.delete(id);
      return id;
    });
    await expectRejectedUnchanged(f, d.mutation(update, { roleId: gone, nombre: "X" }), "NOT_FOUND");
  });

  it("R3 rule 1: a gestor cannot add permissions it lacks to a role", async () => {
    const f = await setup();
    await expectRejectedUnchanged(f, f.as("gestor").mutation(update, { roleId: f.roles.mozo, permisos: ["orders.read", "settings.manage"] }), "FORBIDDEN", MSG.grant);
  });

  it("R3 rule 3: a gestor cannot edit a role that has permissions it lacks", async () => {
    const f = await setup();
    await f.as("dueno").mutation(create, { clave: "contador", nombre: "Contador", permisos: ["reports.read"] });
    const role = (await f.snapshot()).roles.find((r) => r.clave === "contador")!;
    await expectRejectedUnchanged(f, f.as("gestor").mutation(update, { roleId: role._id, nombre: "Otro" }), "FORBIDDEN", MSG.higher);
  });

  it("a gestor edits a role within its own permissions", async () => {
    const f = await setup();
    await f.as("gestor").mutation(update, { roleId: f.roles.mozo, permisos: ["orders.read"] });
    expect((await f.snapshot()).roles.find((r) => r.clave === "mozo")!.permisos).toEqual(["orders.read"]);
  });
});
