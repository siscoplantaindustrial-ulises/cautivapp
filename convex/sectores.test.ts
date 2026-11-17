// @vitest-environment edge-runtime
import { convexTest } from "convex-test";
import { makeFunctionReference } from "convex/server";
import { describe, expect, it } from "vitest";
import { MSG, expectRejectedUnchanged, setup, testModules } from "./_test/access.fixture";
import { testSchema } from "./_test/access.schema";
import { carta } from "./_test/carta.helper";

describe("L2: productionSectors", () => {
  it("asegurar seeds cocina, parrilla y barra, and is idempotent", async () => {
    const f = await setup();
    const first = await f.as("dueno").mutation(carta.sectores.asegurar, {});
    expect(first.map((s) => s.nombre)).toEqual(["cocina", "parrilla", "barra"]);
    const second = await f.as("dueno").mutation(carta.sectores.asegurar, {});
    expect(second).toEqual(first);
    expect(await f.as("mozo").query(carta.sectores.listar, {})).toEqual(first);
  });

  it("asegurar needs products.write; listar needs products.read", async () => {
    const f = await setup();
    await expectRejectedUnchanged(f, () => f.as("cocina").mutation(carta.sectores.asegurar, {}), "FORBIDDEN", MSG.noPermission);
    expect(await f.as("cocina").query(carta.sectores.listar, {})).toEqual([]);
  });

  it("bootstrapOwner seeds the sectors alongside the default roles", async () => {
    const t = convexTest(testSchema, testModules);
    await t.mutation(makeFunctionReference<"mutation">("bootstrap:bootstrapOwner"), { email: "d@example.com" });
    const names = await t.run(async (ctx) => (await ctx.db.query("productionSectors").collect()).map((s) => s.nombre));
    expect(names).toEqual(["cocina", "parrilla", "barra"]);
  });
});
