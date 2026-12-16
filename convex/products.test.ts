// @vitest-environment edge-runtime
import { afterEach, describe, expect, it } from "vitest";
import { MSG, expectRejectedUnchanged, setup } from "./_test/access.fixture";
import { auditRows, carta, categoria, getDoc, producto, sectorIds } from "./_test/carta.helper";
import { SECTOR_OBLIGATORIO_MSG } from "./_lib/carta";
import { setVentasOverrideForTest } from "./_lib/ventas";

afterEach(() => setVentasOverrideForTest(null));

describe("S3/S8/S12: create a product", () => {
  it("stores every field, trims text, deduplicates etiquetas and defaults activo, orden and version", async () => {
    const f = await setup();
    const s = await sectorIds(f);
    const cat = await categoria(f);
    const id = await producto(f, cat, {
      nombre: "  Bife de chorizo ",
      descripcion: " Con papas ",
      precio: 1250000,
      etiquetas: ["sin TACC", "clásico de la casa", "sin TACC"],
      sectores: [s.parrilla, s.cocina],
      modelo3dId: "modelo-1",
    });
    expect(await getDoc(f, "products", id)).toMatchObject({
      categoryId: cat,
      nombre: "Bife de chorizo",
      descripcion: "Con papas",
      precio: 1250000,
      etiquetas: ["sin TACC", "clásico de la casa"],
      sectores: [s.parrilla, s.cocina],
      modelo3dId: "modelo-1",
      controlaStock: false,
      activo: true,
      orden: 1,
      version: 1,
    });
    const second = await producto(f, cat, { nombre: "Otro" });
    expect((await getDoc(f, "products", second))?.orden).toBe(2);
  });

  it("accepts the three etiquetas of the spec", async () => {
    const f = await setup();
    const id = await producto(f, await categoria(f), { etiquetas: ["sin TACC", "vegetariano", "clásico de la casa"] });
    expect((await getDoc(f, "products", id))?.etiquetas).toEqual(["sin TACC", "vegetariano", "clásico de la casa"]);
  });

  it("creating a product does not write audit rows (no previous price)", async () => {
    const f = await setup();
    await producto(f, await categoria(f));
    expect(await auditRows(f)).toEqual([]);
  });

  it.each([
    ["nombre blank", { nombre: "  " }],
    ["precio 0", { precio: 0 }],
    ["precio negative", { precio: -100 }],
    ["precio with decimals", { precio: 100.5 }],
    ["precio Infinity", { precio: Infinity }],
    ["precio NaN", { precio: NaN }],
    ["precio above the sanity cap", { precio: 10_000_000_001 }],
    ["etiqueta outside the closed set", { etiquetas: ["picante"] }],
  ])("rejects %s with INVALID_INPUT and changes nothing", async (_n, extra) => {
    const f = await setup();
    const s = await sectorIds(f);
    const cat = await categoria(f);
    await expectRejectedUnchanged(
      f,
      () =>
        f
          .as("dueno")
          .mutation(carta.products.crear, { categoryId: cat, nombre: "X", precio: 1000, etiquetas: [], sectores: [s.barra], ...extra }),
      "INVALID_INPUT",
    );
  });

  it("rejects a sector that does not exist (INVALID_INPUT) and a category that does not exist (NOT_FOUND)", async () => {
    const f = await setup();
    const s = await sectorIds(f);
    const cat = await categoria(f);
    const gone = await categoria(f, "Gone");
    await f.t.run((ctx) => ctx.db.delete(s.barra));
    await f.as("dueno").mutation(carta.categories.eliminar, { categoryId: gone });
    await expectRejectedUnchanged(
      f,
      () => f.as("dueno").mutation(carta.products.crear, { categoryId: cat, nombre: "X", precio: 1000, etiquetas: [], sectores: [s.barra] }),
      "INVALID_INPUT",
    );
    await expectRejectedUnchanged(
      f,
      () => f.as("dueno").mutation(carta.products.crear, { categoryId: gone, nombre: "X", precio: 1000, etiquetas: [], sectores: [] }),
      "NOT_FOUND",
    );
  });
});

describe("S2/S9/S14: update a product", () => {
  it("patches only the given fields, bumps version, no audit if the price did not change", async () => {
    const f = await setup();
    const id = await producto(f, await categoria(f));
    const r = await f
      .as("dueno")
      .mutation(carta.products.actualizar, { productId: id, versionVista: 1, nombre: "Milanesa napolitana", precio: 85000 });
    expect(r).toEqual({ sobrescribio: false, version: 2 });
    expect(await getDoc(f, "products", id)).toMatchObject({ nombre: "Milanesa napolitana", precio: 85000, version: 2 });
    expect(await auditRows(f)).toEqual([]);
  });

  it("S9: a price change writes exactly one audit row with antes/despues, actor and entity", async () => {
    const f = await setup();
    const id = await producto(f, await categoria(f), { nombre: "Milanesa", precio: 85000 });
    await f.as("dueno").mutation(carta.products.actualizar, { productId: id, versionVista: 1, precio: 90000 });
    const rows = await auditRows(f);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      userId: f.users.dueno,
      accion: "products.priceChange",
      entidad: "products",
      entidadId: id,
      antes: { precio: 85000 },
      despues: { precio: 90000 },
    });
  });

  it("S9: a rejected price change leaves no audit row and no new price", async () => {
    const f = await setup();
    const id = await producto(f, await categoria(f));
    await expectRejectedUnchanged(
      f,
      () => f.as("dueno").mutation(carta.products.actualizar, { productId: id, versionVista: 1, precio: 0 }),
      "INVALID_INPUT",
    );
  });

  it("S14: stale version overwrites and tells so; last write wins", async () => {
    const f = await setup();
    const id = await producto(f, await categoria(f));
    await f.as("dueno").mutation(carta.products.actualizar, { productId: id, versionVista: 1, nombre: "Uno" });
    const r = await f.as("dueno").mutation(carta.products.actualizar, { productId: id, versionVista: 1, nombre: "Dos" });
    expect(r).toEqual({ sobrescribio: true, version: 3 });
    expect((await getDoc(f, "products", id))?.nombre).toBe("Dos");
  });

  it("moving to another category puts it last there; unknown product is NOT_FOUND", async () => {
    const f = await setup();
    const a = await categoria(f, "A");
    const b = await categoria(f, "B");
    const id = await producto(f, a);
    await producto(f, b, { nombre: "En B" });
    await f.as("dueno").mutation(carta.products.actualizar, { productId: id, versionVista: 1, categoryId: b });
    expect(await getDoc(f, "products", id)).toMatchObject({ categoryId: b, orden: 2 });
    await f.as("dueno").mutation(carta.products.eliminar, { productId: id });
    await expectRejectedUnchanged(
      f,
      () => f.as("dueno").mutation(carta.products.actualizar, { productId: id, versionVista: 1, nombre: "X" }),
      "NOT_FOUND",
    );
  });

  it("clearing descripcion with an empty string removes it", async () => {
    const f = await setup();
    const id = await producto(f, await categoria(f), { descripcion: "algo" });
    await f.as("dueno").mutation(carta.products.actualizar, { productId: id, versionVista: 1, descripcion: "" });
    expect((await getDoc(f, "products", id))?.descripcion).toBeUndefined();
  });
});

describe("S2: reorder products within a category", () => {
  it("assigns orden by the given ids; a foreign, missing or duplicate id is INVALID_INPUT", async () => {
    const f = await setup();
    const a = await categoria(f, "A");
    const b = await categoria(f, "B");
    const p1 = await producto(f, a, { nombre: "1" });
    const p2 = await producto(f, a, { nombre: "2" });
    const p3 = await producto(f, a, { nombre: "3" });
    const other = await producto(f, b, { nombre: "otro" });
    await f.as("dueno").mutation(carta.products.reordenar, { categoryId: a, ids: [p3, p1, p2] });
    const list = await f.as("dueno").query(carta.products.listar, { categoryId: a });
    expect(list.map((p) => [p.nombre, p.orden])).toEqual([["3", 1], ["1", 2], ["2", 3]]);
    for (const ids of [[p1, p2], [p1, p2, p3, other], [p1, p1, p2, p3]]) {
      await expectRejectedUnchanged(
        f,
        () => f.as("dueno").mutation(carta.products.reordenar, { categoryId: a, ids }),
        "INVALID_INPUT",
      );
    }
  });
});

describe("S5/S10/S15: activo, delete vs deactivate", () => {
  it("setActivo toggles", async () => {
    const f = await setup();
    const id = await producto(f, await categoria(f));
    await f.as("dueno").mutation(carta.products.setActivo, { productId: id, activo: false });
    expect((await getDoc(f, "products", id))?.activo).toBe(false);
  });

  it("deletes a product without sales, with its groups and options", async () => {
    const f = await setup();
    const id = await producto(f, await categoria(f));
    const g = await f
      .as("dueno")
      .mutation(carta.modifiers.crearGrupo, { productId: id, nombre: "Punto", obligatorio: false, minimo: 0, maximo: 1 });
    await f.as("dueno").mutation(carta.modifiers.crearOpcion, { groupId: g.id, nombre: "Jugoso", precioAdicional: 0 });
    await f.as("dueno").mutation(carta.products.eliminar, { productId: id });
    const left = await f.t.run(async (ctx) => [
      (await ctx.db.query("products").collect()).length,
      (await ctx.db.query("modifierGroups").collect()).length,
      (await ctx.db.query("modifierOptions").collect()).length,
    ]);
    expect(left).toEqual([0, 0, 0]);
  });

  it("S15 (eliminar-entidades S6): deactivate a product with sales (allowed); deleting it soft-deletes the row instead of CONFLICT", async () => {
    const f = await setup();
    const id = await producto(f, await categoria(f));
    setVentasOverrideForTest(async (_ctx, productId) => productId === id);
    await f.as("dueno").mutation(carta.products.setActivo, { productId: id, activo: false });
    expect((await getDoc(f, "products", id))?.activo).toBe(false);
    await f.as("dueno").mutation(carta.products.eliminar, { productId: id });
    expect(await getDoc(f, "products", id)).toMatchObject({ eliminada: true });
    await expectRejectedUnchanged(f, () => f.as("dueno").mutation(carta.products.eliminar, { productId: id }), "NOT_FOUND");
  });
});

describe("S13: permissions and listing", () => {
  it("mozo, cocina and encargado cannot write products (FORBIDDEN, nothing changes)", async () => {
    const f = await setup();
    const cat = await categoria(f);
    const id = await producto(f, cat);
    for (const who of ["mozo", "cocina", "encargado"] as const) {
      const calls = [
        () => f.as(who).mutation(carta.products.crear, { categoryId: cat, nombre: "X", precio: 1000, etiquetas: [], sectores: [] }),
        () => f.as(who).mutation(carta.products.actualizar, { productId: id, versionVista: 1, precio: 2000 }),
        () => f.as(who).mutation(carta.products.reordenar, { categoryId: cat, ids: [id] }),
        () => f.as(who).mutation(carta.products.setActivo, { productId: id, activo: false }),
        () => f.as(who).mutation(carta.products.eliminar, { productId: id }),
      ];
      for (const call of calls) await expectRejectedUnchanged(f, call, "FORBIDDEN", MSG.noPermission);
    }
  });

  it("listar (products.read) returns all products in order, filterable by category, with disponible", async () => {
    const f = await setup();
    const a = await categoria(f, "A");
    const b = await categoria(f, "B");
    await producto(f, a, { nombre: "a1" });
    await producto(f, b, { nombre: "b1" });
    expect((await f.as("mozo").query(carta.products.listar, {})).map((p) => p.nombre)).toEqual(["a1", "b1"]);
    const onlyB = await f.as("cocina").query(carta.products.listar, { categoryId: b });
    expect(onlyB.map((p) => [p.nombre, p.disponible, p.agotadoHasta, p.fotoUrl])).toEqual([["b1", true, null, null]]);
  });
});

describe("S11: a new product needs a sector", () => {
  const nuevo = (f: Awaited<ReturnType<typeof setup>>, cat: Awaited<ReturnType<typeof categoria>>, sectores: unknown[]) => () =>
    f.as("dueno").mutation(carta.products.crear, { categoryId: cat, nombre: "X", precio: 1000, etiquetas: [], sectores });

  it("rejects creating without sectors with the exact message and stores nothing", async () => {
    const f = await setup();
    const cat = await categoria(f);
    expect(SECTOR_OBLIGATORIO_MSG).toBe("Elegí en qué sector se prepara el plato.");
    await expectRejectedUnchanged(f, nuevo(f, cat, []), "INVALID_INPUT", "Elegí en qué sector se prepara el plato.");
  });

  it("creates with one sector", async () => {
    const f = await setup();
    const s = await sectorIds(f);
    const cat = await categoria(f);
    const r = await nuevo(f, cat, [s.cocina])();
    expect((await getDoc(f, "products", r.id))?.sectores).toEqual([s.cocina]);
  });

  it("editing a legacy product without sector does not require one", async () => {
    const f = await setup();
    const cat = await categoria(f);
    const id = await f.t.run((ctx) =>
      ctx.db.insert("products", { categoryId: cat, nombre: "Viejo", precio: 1000, etiquetas: [], sectores: [], controlaStock: false, activo: true, orden: 1, version: 1 }),
    );
    await f.as("dueno").mutation(carta.products.actualizar, { productId: id, versionVista: 1, precio: 2000, sectores: [] });
    expect(await getDoc(f, "products", id)).toMatchObject({ precio: 2000, sectores: [] });
  });

  it("removing every sector of a product that has one is rejected and changes nothing", async () => {
    const f = await setup();
    const s = await sectorIds(f);
    const id = await producto(f, await categoria(f), { sectores: [s.barra] });
    await expectRejectedUnchanged(
      f,
      () => f.as("dueno").mutation(carta.products.actualizar, { productId: id, versionVista: 1, sectores: [] }),
      "INVALID_INPUT",
      "Elegí en qué sector se prepara el plato.",
    );
  });
});
