// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { describe, expect, it } from "vitest";
import type { Id } from "./_generated/dataModel";
import { expectError, setup } from "./_test/access.fixture";
import { carta, categoria, producto } from "./_test/carta.helper";

type Args = Record<string, unknown>;
type ProductoPublico = {
  _id: Id<"products">;
  nombre: string;
  descripcion: string | null;
  precio: number;
  etiquetas: string[];
  fotoUrl: string | null;
  disponible: boolean;
  tieneVariantes: boolean;
};
type CategoriaPublica = { _id: Id<"categories">; nombre: string; productos: ProductoPublico[] };
type Plato = ProductoPublico & {
  grupos: { _id: Id<"modifierGroups">; nombre: string; obligatorio: boolean; minimo: number; maximo: number; opciones: { _id: Id<"modifierOptions">; nombre: string; precioAdicional: number }[] }[];
};

const pub = {
  carta: makeFunctionReference<"query", Args, CategoriaPublica[]>("cartaPublica:carta"),
  plato: makeFunctionReference<"query", Args, Plato | null>("cartaPublica:plato"),
  precio: makeFunctionReference<"query", Args, { total: number; completa: boolean }>("cartaPublica:precio"),
};

async function conVariantes(f: Awaited<ReturnType<typeof setup>>, productId: Id<"products">) {
  const dueno = f.as("dueno");
  const punto = (await dueno.mutation(carta.modifiers.crearGrupo, { productId, nombre: "Punto", obligatorio: true, minimo: 1, maximo: 1 })).id;
  const jugoso = (await dueno.mutation(carta.modifiers.crearOpcion, { groupId: punto, nombre: "Jugoso", precioAdicional: 0 })).id;
  const extras = (await dueno.mutation(carta.modifiers.crearGrupo, { productId, nombre: "Extras", obligatorio: false, minimo: 0, maximo: 2 })).id;
  const queso = (await dueno.mutation(carta.modifiers.crearOpcion, { groupId: extras, nombre: "Queso", precioAdicional: 50000 })).id;
  const panceta = (await dueno.mutation(carta.modifiers.crearOpcion, { groupId: extras, nombre: "Panceta", precioAdicional: 70000 })).id;
  await dueno.mutation(carta.modifiers.setOpcionActiva, { optionId: panceta, activa: false });
  return { jugoso, queso, panceta };
}

describe("RF1: the carta is read without an account", () => {
  it("lists active categories in order with their active products, public fields only", async () => {
    const f = await setup();
    const platos = await categoria(f, "Platos");
    const bebidas = await categoria(f, "Bebidas");
    const bife = await producto(f, platos, { nombre: "Bife", precio: 1250000, descripcion: "Con papas", etiquetas: ["sin TACC"] });
    await producto(f, bebidas, { nombre: "Agua", precio: 150000 });
    await conVariantes(f, bife);

    const result = await f.t.query(pub.carta, {});

    expect(result.map((c) => c.nombre)).toEqual(["Platos", "Bebidas"]);
    expect(result[0].productos).toEqual([
      { _id: bife, nombre: "Bife", descripcion: "Con papas", precio: 1250000, etiquetas: ["sin TACC"], fotoUrl: null, disponible: true, tieneVariantes: true },
    ]);
    expect(result[1].productos[0]).toMatchObject({ nombre: "Agua", descripcion: null, tieneVariantes: false });
  });
});

describe("R1: inactive products do not appear; sold-out ones appear marked", () => {
  it("hides inactive products, inactive categories and categories left empty", async () => {
    const f = await setup();
    const platos = await categoria(f, "Platos");
    const postres = await categoria(f, "Postres");
    const oculta = await categoria(f, "Oculta");
    await producto(f, platos, { nombre: "Visible" });
    const inactivo = await producto(f, platos, { nombre: "Inactivo" });
    const flan = await producto(f, postres, { nombre: "Flan" });
    await producto(f, oculta, { nombre: "En categoría oculta" });
    await f.as("dueno").mutation(carta.products.setActivo, { productId: inactivo, activo: false });
    await f.as("dueno").mutation(carta.products.setActivo, { productId: flan, activo: false });
    await f.as("dueno").mutation(carta.categories.setActiva, { categoryId: oculta, activa: false });

    const result = await f.t.query(pub.carta, {});

    expect(result.map((c) => [c.nombre, c.productos.map((p) => p.nombre)])).toEqual([["Platos", ["Visible"]]]);
    expect(await f.t.query(pub.plato, { productId: inactivo })).toBeNull();
  });

  it("a malformed or foreign id in the plato URL reads as not found, not as an error", async () => {
    const f = await setup();
    const cat = await categoria(f);
    expect(await f.t.query(pub.plato, { productId: "no-es-un-id" })).toBeNull();
    expect(await f.t.query(pub.plato, { productId: cat })).toBeNull();
  });

  it("a sold-out product appears with disponible false, in the carta and the plato", async () => {
    const f = await setup();
    const id = await producto(f, await categoria(f));
    await f.as("dueno").mutation(carta.disponibilidad.marcarAgotado, { productId: id, hastaNuevoAviso: true });

    expect((await f.t.query(pub.carta, {}))[0].productos[0]).toMatchObject({ _id: id, disponible: false });
    expect(await f.t.query(pub.plato, { productId: id })).toMatchObject({ _id: id, disponible: false });
  });
});

describe("S3: the plato shows its variants", () => {
  it("returns the groups with their active options only", async () => {
    const f = await setup();
    const id = await producto(f, await categoria(f), { nombre: "Bife", precio: 1250000 });
    const { jugoso, queso } = await conVariantes(f, id);

    const plato = await f.t.query(pub.plato, { productId: id });

    expect(plato?.grupos.map((g) => [g.nombre, g.obligatorio, g.minimo, g.maximo, g.opciones])).toEqual([
      ["Punto", true, 1, 1, [{ _id: jugoso, nombre: "Jugoso", precioAdicional: 0 }]],
      ["Extras", false, 0, 2, [{ _id: queso, nombre: "Queso", precioAdicional: 50000 }]],
    ]);
  });
});

describe("R3: the final price is computed on the server", () => {
  it("adds the chosen options to the base price and reports completeness", async () => {
    const f = await setup();
    const id = await producto(f, await categoria(f), { precio: 1250000 });
    const { jugoso, queso } = await conVariantes(f, id);

    expect(await f.t.query(pub.precio, { productId: id, opciones: [] })).toEqual({ total: 1250000, completa: false });
    expect(await f.t.query(pub.precio, { productId: id, opciones: [jugoso, queso] })).toEqual({ total: 1300000, completa: true });
  });

  it("rejects an inactive option and a product that is not public", async () => {
    const f = await setup();
    const id = await producto(f, await categoria(f));
    const { panceta } = await conVariantes(f, id);
    await expectError(f.t.query(pub.precio, { productId: id, opciones: [panceta] }), "INVALID_INPUT");

    await f.as("dueno").mutation(carta.products.setActivo, { productId: id, activo: false });
    await expectError(f.t.query(pub.precio, { productId: id, opciones: [] }), "NOT_FOUND");
  });

  it("RF2/S14: a price change is visible on the next read without reloading the page", async () => {
    const f = await setup();
    const id = await producto(f, await categoria(f), { precio: 100000 });
    await f.as("dueno").mutation(carta.products.actualizar, { productId: id, versionVista: 1, precio: 120000 });

    expect((await f.t.query(pub.carta, {}))[0].productos[0].precio).toBe(120000);
    expect(await f.t.query(pub.precio, { productId: id, opciones: [] })).toEqual({ total: 120000, completa: true });
  });
});
