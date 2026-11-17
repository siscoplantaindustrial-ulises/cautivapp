// @vitest-environment edge-runtime
import { describe, expect, it } from "vitest";
import { MSG, expectRejectedUnchanged, setup } from "./_test/access.fixture";
import { carta, categoria, getDoc, producto } from "./_test/carta.helper";

describe("S2/S12: categories CRUD", () => {
  it("creates with trimmed nombre, next orden, activa and version 1; lists in order", async () => {
    const f = await setup();
    const a = await categoria(f, "  Entradas  ");
    const b = await categoria(f, "Platos");
    const list = await f.as("dueno").query(carta.categories.listar, {});
    expect(list.map((c) => [c._id, c.nombre, c.orden, c.activa, c.version])).toEqual([
      [a, "Entradas", 1, true, 1],
      [b, "Platos", 2, true, 1],
    ]);
  });

  it.each([[""], ["   "]])("rejects nombre %j with INVALID_INPUT and changes nothing", async (nombre) => {
    const f = await setup();
    await expectRejectedUnchanged(f, () => f.as("dueno").mutation(carta.categories.crear, { nombre }), "INVALID_INPUT");
  });

  it("reorders: orden follows the given ids; list reflects it", async () => {
    const f = await setup();
    const [a, b, c] = [await categoria(f, "A"), await categoria(f, "B"), await categoria(f, "C")];
    await f.as("dueno").mutation(carta.categories.reordenar, { ids: [c, a, b] });
    const list = await f.as("dueno").query(carta.categories.listar, {});
    expect(list.map((x) => [x.nombre, x.orden])).toEqual([["C", 1], ["A", 2], ["B", 3]]);
  });

  it("reorder with a missing, duplicated or unknown id is INVALID_INPUT and changes nothing", async () => {
    const f = await setup();
    const [a, b] = [await categoria(f, "A"), await categoria(f, "B")];
    const gone = await categoria(f, "Gone");
    await f.as("dueno").mutation(carta.categories.eliminar, { categoryId: gone });
    for (const ids of [[a], [a, a], [a, b, gone], []]) {
      await expectRejectedUnchanged(f, () => f.as("dueno").mutation(carta.categories.reordenar, { ids }), "INVALID_INPUT");
    }
  });

  it("setActiva toggles activa", async () => {
    const f = await setup();
    const a = await categoria(f);
    await f.as("dueno").mutation(carta.categories.setActiva, { categoryId: a, activa: false });
    expect((await getDoc(f, "categories", a))?.activa).toBe(false);
    await f.as("dueno").mutation(carta.categories.setActiva, { categoryId: a, activa: true });
    expect((await getDoc(f, "categories", a))?.activa).toBe(true);
  });

  it("deletes an empty category; refuses one with products (CONFLICT) and changes nothing", async () => {
    const f = await setup();
    const empty = await categoria(f, "Vacía");
    const full = await categoria(f, "Llena");
    await producto(f, full);
    await f.as("dueno").mutation(carta.categories.eliminar, { categoryId: empty });
    expect(await getDoc(f, "categories", empty)).toBeNull();
    await expectRejectedUnchanged(f, () => f.as("dueno").mutation(carta.categories.eliminar, { categoryId: full }), "CONFLICT");
    await expectRejectedUnchanged(f, () => f.as("dueno").mutation(carta.categories.eliminar, { categoryId: empty }), "NOT_FOUND");
  });
});

describe("S14: concurrent edit, last write wins with notice", () => {
  it("update with the version seen: no notice; stale version: last write wins and sobrescribio is true", async () => {
    const f = await setup();
    const a = await categoria(f, "Original");
    const first = await f.as("dueno").mutation(carta.categories.actualizar, { categoryId: a, nombre: "Uno", versionVista: 1 });
    expect(first).toEqual({ sobrescribio: false, version: 2 });
    const second = await f.as("dueno").mutation(carta.categories.actualizar, { categoryId: a, nombre: "Dos", versionVista: 1 });
    expect(second).toEqual({ sobrescribio: true, version: 3 });
    expect(await getDoc(f, "categories", a)).toMatchObject({ nombre: "Dos", version: 3 });
  });

  it("an invalid update (blank nombre) changes nothing", async () => {
    const f = await setup();
    const a = await categoria(f);
    await expectRejectedUnchanged(f, () => f.as("dueno").mutation(carta.categories.actualizar, { categoryId: a, nombre: " ", versionVista: 1 }), "INVALID_INPUT");
  });
});

describe("S13: permissions", () => {
  it("mozo, cocina and encargado cannot edit categories (FORBIDDEN, nothing changes)", async () => {
    const f = await setup();
    const a = await categoria(f);
    const calls = (who: "mozo" | "cocina" | "encargado") => [
      () => f.as(who).mutation(carta.categories.crear, { nombre: "X" }),
      () => f.as(who).mutation(carta.categories.actualizar, { categoryId: a, nombre: "X", versionVista: 1 }),
      () => f.as(who).mutation(carta.categories.reordenar, { ids: [a] }),
      () => f.as(who).mutation(carta.categories.setActiva, { categoryId: a, activa: false }),
      () => f.as(who).mutation(carta.categories.eliminar, { categoryId: a }),
    ];
    for (const who of ["mozo", "cocina", "encargado"] as const) {
      for (const call of calls(who)) await expectRejectedUnchanged(f, call, "FORBIDDEN", MSG.noPermission);
    }
  });

  it("products.read lists (mozo can), a user without membership cannot", async () => {
    const f = await setup();
    await categoria(f);
    expect(await f.as("mozo").query(carta.categories.listar, {})).toHaveLength(1);
    await expect(f.as("sinMembresia").query(carta.categories.listar, {})).rejects.toBeDefined();
  });
});
