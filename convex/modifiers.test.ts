// @vitest-environment edge-runtime
import { describe, expect, it } from "vitest";
import { MSG, expectRejectedUnchanged, setup } from "./_test/access.fixture";
import { auditRows, carta, categoria, getDoc, producto } from "./_test/carta.helper";

const grupo = { nombre: "Punto de cocción", obligatorio: true, minimo: 1, maximo: 1 };
async function world() {
  const f = await setup();
  const productId = await producto(f, await categoria(f));
  return { f, productId };
}

describe("S4/S12: modifier groups", () => {
  it("creates a group and lists it with its options", async () => {
    const { f, productId } = await world();
    const g = await f.as("dueno").mutation(carta.modifiers.crearGrupo, { productId, ...grupo, nombre: " Punto de cocción " });
    const o = await f.as("dueno").mutation(carta.modifiers.crearOpcion, { groupId: g.id, nombre: " Jugoso ", precioAdicional: 0 });
    const list = await f.as("mozo").query(carta.modifiers.listarPorProducto, { productId });
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ nombre: "Punto de cocción", obligatorio: true, minimo: 1, maximo: 1 });
    expect(list[0].opciones).toMatchObject([{ _id: o.id, nombre: "Jugoso", precioAdicional: 0, activa: true }]);
  });

  it.each([
    ["nombre blank", { nombre: " " }],
    ["minimo > maximo", { minimo: 3, maximo: 2 }],
    ["minimo negative", { minimo: -1 }],
    ["maximo not an integer", { maximo: 1.5 }],
    ["maximo 0", { minimo: 0, maximo: 0 }],
  ])("rejects %s with INVALID_INPUT and changes nothing", async (_n, extra) => {
    const { f, productId } = await world();
    await expectRejectedUnchanged(
      f,
      () => f.as("dueno").mutation(carta.modifiers.crearGrupo, { productId, ...grupo, ...extra }),
      "INVALID_INPUT",
    );
  });

  it("accepts minimo equal to maximo and minimo 0", async () => {
    const { f, productId } = await world();
    await f.as("dueno").mutation(carta.modifiers.crearGrupo, { productId, ...grupo, minimo: 2, maximo: 2 });
    await f.as("dueno").mutation(carta.modifiers.crearGrupo, { productId, ...grupo, obligatorio: false, minimo: 0, maximo: 3 });
  });

  it("update validates the merged minimo/maximo; S14 version notice; unknown product is NOT_FOUND", async () => {
    const { f, productId } = await world();
    const g = await f.as("dueno").mutation(carta.modifiers.crearGrupo, { productId, ...grupo, minimo: 1, maximo: 2 });
    await expectRejectedUnchanged(
      f,
      () => f.as("dueno").mutation(carta.modifiers.actualizarGrupo, { groupId: g.id, versionVista: 1, minimo: 3 }),
      "INVALID_INPUT",
    );
    expect(await f.as("dueno").mutation(carta.modifiers.actualizarGrupo, { groupId: g.id, versionVista: 1, maximo: 5 })).toEqual({
      sobrescribio: false,
      version: 2,
    });
    expect(await f.as("dueno").mutation(carta.modifiers.actualizarGrupo, { groupId: g.id, versionVista: 1, nombre: "Otro" })).toEqual({
      sobrescribio: true,
      version: 3,
    });
    expect(await getDoc(f, "modifierGroups", g.id)).toMatchObject({ nombre: "Otro", minimo: 1, maximo: 5 });
    await f.as("dueno").mutation(carta.products.eliminar, { productId });
    await expectRejectedUnchanged(
      f,
      () => f.as("dueno").mutation(carta.modifiers.crearGrupo, { productId, ...grupo }),
      "NOT_FOUND",
    );
  });

  it("deleting a group deletes its options", async () => {
    const { f, productId } = await world();
    const g = await f.as("dueno").mutation(carta.modifiers.crearGrupo, { productId, ...grupo });
    await f.as("dueno").mutation(carta.modifiers.crearOpcion, { groupId: g.id, nombre: "A", precioAdicional: 100 });
    await f.as("dueno").mutation(carta.modifiers.eliminarGrupo, { groupId: g.id });
    expect(await f.t.run(async (ctx) => (await ctx.db.query("modifierOptions").collect()).length)).toBe(0);
    await expectRejectedUnchanged(f, () => f.as("dueno").mutation(carta.modifiers.eliminarGrupo, { groupId: g.id }), "NOT_FOUND");
  });
});

describe("S4/S12: modifier options", () => {
  async function withGroup() {
    const w = await world();
    const g = await w.f.as("dueno").mutation(carta.modifiers.crearGrupo, { productId: w.productId, ...grupo });
    return { ...w, groupId: g.id };
  }

  it.each([[-1], [1.5], [Infinity]])("rejects precioAdicional %s with INVALID_INPUT", async (precioAdicional) => {
    const { f, groupId } = await withGroup();
    await expectRejectedUnchanged(
      f,
      () => f.as("dueno").mutation(carta.modifiers.crearOpcion, { groupId, nombre: "X", precioAdicional }),
      "INVALID_INPUT",
    );
  });

  it("rejects a blank nombre", async () => {
    const { f, groupId } = await withGroup();
    await expectRejectedUnchanged(
      f,
      () => f.as("dueno").mutation(carta.modifiers.crearOpcion, { groupId, nombre: "", precioAdicional: 0 }),
      "INVALID_INPUT",
    );
  });

  it("S9: changing a surcharge writes one audit row (modifierOptions.priceChange); other edits write none", async () => {
    const { f, groupId } = await withGroup();
    const o = await f.as("dueno").mutation(carta.modifiers.crearOpcion, { groupId, nombre: "Queso", precioAdicional: 5000 });
    await f.as("dueno").mutation(carta.modifiers.actualizarOpcion, { optionId: o.id, versionVista: 1, nombre: "Queso extra" });
    expect(await auditRows(f)).toEqual([]);
    expect(
      await f.as("dueno").mutation(carta.modifiers.actualizarOpcion, { optionId: o.id, versionVista: 1, precioAdicional: 0 }),
    ).toEqual({ sobrescribio: true, version: 3 });
    const rows = await auditRows(f);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      userId: f.users.dueno,
      accion: "modifierOptions.priceChange",
      entidad: "modifierOptions",
      entidadId: o.id,
      antes: { precioAdicional: 5000 },
      despues: { precioAdicional: 0 },
    });
    await expectRejectedUnchanged(
      f,
      () => f.as("dueno").mutation(carta.modifiers.actualizarOpcion, { optionId: o.id, versionVista: 3, precioAdicional: -5 }),
      "INVALID_INPUT",
    );
  });

  it("setOpcionActiva and eliminarOpcion", async () => {
    const { f, groupId } = await withGroup();
    const o = await f.as("dueno").mutation(carta.modifiers.crearOpcion, { groupId, nombre: "A", precioAdicional: 0 });
    await f.as("dueno").mutation(carta.modifiers.setOpcionActiva, { optionId: o.id, activa: false });
    expect((await getDoc(f, "modifierOptions", o.id))?.activa).toBe(false);
    await f.as("dueno").mutation(carta.modifiers.eliminarOpcion, { optionId: o.id });
    expect(await getDoc(f, "modifierOptions", o.id)).toBeNull();
  });
});

describe("S13: permissions", () => {
  it("mozo, cocina and encargado cannot edit groups or options", async () => {
    const { f, productId } = await world();
    const g = await f.as("dueno").mutation(carta.modifiers.crearGrupo, { productId, ...grupo });
    const o = await f.as("dueno").mutation(carta.modifiers.crearOpcion, { groupId: g.id, nombre: "A", precioAdicional: 0 });
    for (const who of ["mozo", "cocina", "encargado"] as const) {
      const m = f.as(who);
      const calls = [
        () => m.mutation(carta.modifiers.crearGrupo, { productId, ...grupo }),
        () => m.mutation(carta.modifiers.actualizarGrupo, { groupId: g.id, versionVista: 1, nombre: "X" }),
        () => m.mutation(carta.modifiers.eliminarGrupo, { groupId: g.id }),
        () => m.mutation(carta.modifiers.crearOpcion, { groupId: g.id, nombre: "B", precioAdicional: 0 }),
        () => m.mutation(carta.modifiers.actualizarOpcion, { optionId: o.id, versionVista: 1, precioAdicional: 1 }),
        () => m.mutation(carta.modifiers.setOpcionActiva, { optionId: o.id, activa: false }),
        () => m.mutation(carta.modifiers.eliminarOpcion, { optionId: o.id }),
      ];
      for (const call of calls) await expectRejectedUnchanged(f, call, "FORBIDDEN", MSG.noPermission);
    }
  });
});
