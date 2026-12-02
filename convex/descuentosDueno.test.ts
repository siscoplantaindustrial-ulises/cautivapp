// @vitest-environment edge-runtime
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeFunctionReference } from "convex/server";
import { PERMISSIONS } from "./_lib/catalog";
import { MSG, expectRejectedUnchanged } from "./_test/access.fixture";
import { api, base, enviar, flan, salon } from "./_test/descuentos.helper";

/** descuentos-puntuales T6 (S3, L8/L9): the system role dueno always holds the whole catalog, computed. */

const me = makeFunctionReference<"query">("users:me");
const roleList = makeFunctionReference<"query">("roles:list");
const roleUpdate = makeFunctionReference<"mutation">("roles:update");

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

type F = Awaited<ReturnType<typeof salon>>["f"];

/** A bar created before `discounts.approve` existed: stored lists lack it, dueno and encargado alike. */
async function barraVieja(f: F) {
  await f.t.run(async (ctx) => {
    for (const clave of ["dueno", "encargado"]) {
      const r = await ctx.db.query("roles").withIndex("by_clave", (q) => q.eq("clave", clave)).unique();
      await ctx.db.patch(r!._id, { permisos: r!.permisos.filter((p) => p !== "discounts.approve") });
    }
  });
}

describe("S3: a stale dueno row still means every permission", () => {
  it("the active owner is an authorizer; the non-system encargado keeps its stored list", async () => {
    const { f } = await salon();
    await barraVieja(f);
    const lista = await f.as("mozo").query(api.autorizadores, {});
    expect(lista.map((u) => u.nombre).sort()).toEqual(["dueno"]);
  });

  it("the owner can use pendientes and the discount authorized by them is accepted", async () => {
    const { f, c, mesa3 } = await salon();
    await barraVieja(f);
    expect(await f.as("dueno").query(api.pendientes, {})).toEqual([]);
    await enviar(f, mesa3, [flan(c)]);
    await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno));
  });

  it("aprobar passes the permission check for the owner and not for the encargado", async () => {
    const { f, c, mesa3 } = await salon();
    await enviar(f, mesa3, [flan(c)]);
    const { id } = await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno));
    await barraVieja(f);
    await expectRejectedUnchanged(f, f.as("encargado").mutation(api.aprobar, { discountId: id }), "FORBIDDEN", MSG.noPermission);
    // The owner gets past the permission: the discount is already applied, so the transition is what fails.
    await expectRejectedUnchanged(f, f.as("dueno").mutation(api.aprobar, { discountId: id }), "INVALID_TRANSITION");
  });

  it("users:me lists the whole catalog for the owner, the stored list for the encargado", async () => {
    const { f } = await salon();
    await barraVieja(f);
    const dueno = (await f.as("dueno").query(me, {})) as { permisos: string[] };
    expect(dueno.permisos).toEqual([...PERMISSIONS].sort());
    const enc = (await f.as("encargado").query(me, {})) as { permisos: string[] };
    expect(enc.permisos).not.toContain("discounts.approve");
  });

  it("roles:list shows the whole catalog for dueno and the stored list for the others", async () => {
    const { f } = await salon();
    await barraVieja(f);
    const rows = (await f.as("dueno").query(roleList, {})) as { clave: string; permisos: string[] }[];
    expect(rows.find((r) => r.clave === "dueno")!.permisos.slice().sort()).toEqual([...PERMISSIONS].sort());
    expect(rows.find((r) => r.clave === "encargado")!.permisos).not.toContain("discounts.approve");
  });

  it("the dueno role is still not editable and stored data is not rewritten", async () => {
    const { f } = await salon();
    await barraVieja(f);
    await expectRejectedUnchanged(f, f.as("dueno").mutation(roleUpdate, { roleId: f.roles.dueno, permisos: [] }), "FORBIDDEN", MSG.systemRole);
  });
});
