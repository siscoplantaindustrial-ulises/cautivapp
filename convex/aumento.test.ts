// @vitest-environment edge-runtime
import type { Id } from "./_generated/dataModel";
import { describe, expect, it } from "vitest";
import { MSG, expectRejectedUnchanged, setup } from "./_test/access.fixture";
import { auditRows, carta, categoria, getDoc, producto } from "./_test/carta.helper";

async function laCarta() {
  const f = await setup();
  const platos = await categoria(f, "Platos");
  const bebidas = await categoria(f, "Bebidas");
  const milanesa = await producto(f, platos, { nombre: "Milanesa", precio: 85000 });
  const bife = await producto(f, platos, { nombre: "Bife", precio: 120050 });
  const gaseosa = await producto(f, bebidas, { nombre: "Gaseosa", precio: 30000 });
  return { f, platos, bebidas, milanesa, bife, gaseosa };
}
/** Applies what the preview shows, like the panel does. */
async function aplicarVista(
  f: Awaited<ReturnType<typeof setup>>,
  args: { porcentaje: number; categoryId?: Id<"categories"> },
  who: "dueno" | "mozo" | "cocina" | "encargado" = "dueno",
) {
  const rows = await f.as("dueno").query(carta.aumento.vistaPrevia, args);
  const esperado = rows.map((r) => ({ productId: r.productId, precioAntes: r.precioAntes }));
  return f.as(who).mutation(carta.aumento.aplicar, { ...args, esperado });
}
const precios = async (f: Awaited<ReturnType<typeof setup>>) =>
  Object.fromEntries((await f.t.run((ctx) => ctx.db.query("products").collect())).map((p) => [p.nombre, p.precio]));

describe("S6/S15: 12 % increase on a category, with rounding to $10", () => {
  it("preview shows before/after per product of that category and writes nothing", async () => {
    const { f, platos, milanesa, bife } = await laCarta();
    const before = await f.snapshot();
    const rows = await f.as("dueno").query(carta.aumento.vistaPrevia, { porcentaje: 12, categoryId: platos });
    expect(rows).toEqual([
      { productId: milanesa, nombre: "Milanesa", categoryId: platos, precioAntes: 85000, precioDespues: 95000 },
      { productId: bife, nombre: "Bife", categoryId: platos, precioAntes: 120050, precioDespues: 134000 },
    ]);
    expect(await f.snapshot()).toEqual(before);
  });

  it("apply writes the same prices as the preview, only for that category, and audits each change (S9)", async () => {
    const { f, platos, milanesa, bife } = await laCarta();
    const preview = await f.as("dueno").query(carta.aumento.vistaPrevia, { porcentaje: 12, categoryId: platos });
    const r = await aplicarVista(f, { porcentaje: 12, categoryId: platos });
    expect(r).toEqual({ cambiados: 2, filas: preview });
    expect(await precios(f)).toEqual({ Milanesa: 95000, Bife: 134000, Gaseosa: 30000 });
    const rows = await auditRows(f);
    expect(rows).toHaveLength(2);
    const byId = new Map(rows.map((x) => [x.entidadId, x]));
    expect(byId.get(milanesa)).toMatchObject({
      userId: f.users.dueno,
      accion: "products.priceChange",
      entidad: "products",
      antes: { precio: 85000 },
      despues: { precio: 95000 },
      motivo: "Aumento masivo de 12 %",
    });
    expect(byId.get(bife)).toMatchObject({ antes: { precio: 120050 }, despues: { precio: 134000 } });
    expect((await getDoc(f, "products", milanesa))?.version).toBe(2);
  });

  it("without category it covers the whole carta, inactive products included", async () => {
    const { f, gaseosa } = await laCarta();
    await f.as("dueno").mutation(carta.products.setActivo, { productId: gaseosa, activo: false });
    const r = await aplicarVista(f, { porcentaje: 10 });
    expect(r.cambiados).toBe(3);
    expect(await precios(f)).toEqual({ Milanesa: 94000, Bife: 132000, Gaseosa: 33000 });
  });

  it("a product whose price does not change after rounding is listed but not written nor audited", async () => {
    const { f, bebidas, gaseosa } = await laCarta();
    const r = await aplicarVista(f, { porcentaje: 1, categoryId: bebidas });
    expect(r.cambiados).toBe(0);
    expect(r.filas).toEqual([
      { productId: gaseosa, nombre: "Gaseosa", categoryId: bebidas, precioAntes: 30000, precioDespues: 30000 },
    ]);
    expect(await auditRows(f)).toEqual([]);
    expect((await getDoc(f, "products", gaseosa))?.version).toBe(1);
  });

  it("rounds to the unit of the configuracion row", async () => {
    const { f, platos } = await laCarta();
    await f.t.run((ctx) =>
      ctx.db.insert("configuracion", {
        zonaHoraria: "America/Argentina/Buenos_Aires",
        moneda: "ARS",
        redondeoCentavos: 5000,
        cierreDia: "04:00",
      }),
    );
    await aplicarVista(f, { porcentaje: 12, categoryId: platos });
    expect(await precios(f)).toMatchObject({ Milanesa: 95000, Bife: 135000 });
  });

  it("a stale preview is CONFLICT: nothing is written or audited; the refreshed list applies", async () => {
    const { f, platos, milanesa } = await laCarta();
    const args = { porcentaje: 12, categoryId: platos };
    const rows = await f.as("dueno").query(carta.aumento.vistaPrevia, args);
    const esperado = rows.map((r) => ({ productId: r.productId, precioAntes: r.precioAntes }));
    await f.as("dueno").mutation(carta.products.actualizar, { productId: milanesa, versionVista: 1, precio: 90000 });
    const audited = await auditRows(f);
    await expectRejectedUnchanged(f, () => f.as("dueno").mutation(carta.aumento.aplicar, { ...args, esperado }), "CONFLICT");
    expect(await auditRows(f)).toEqual(audited);
    expect(await precios(f)).toMatchObject({ Milanesa: 90000, Bife: 120050 });
    const r = await aplicarVista(f, args);
    expect(r.cambiados).toBe(2);
    expect(await precios(f)).toMatchObject({ Milanesa: 101000, Bife: 134000 });
  });

  it("an expected list with a missing, extra or repeated row is CONFLICT", async () => {
    const { f, platos, milanesa, bife, gaseosa } = await laCarta();
    const args = { porcentaje: 12, categoryId: platos };
    const m = { productId: milanesa, precioAntes: 85000 };
    const b = { productId: bife, precioAntes: 120050 };
    const g = { productId: gaseosa, precioAntes: 30000 };
    for (const esperado of [[m], [m, b, g], [m, m], []]) {
      await expectRejectedUnchanged(f, () => f.as("dueno").mutation(carta.aumento.aplicar, { ...args, esperado }), "CONFLICT");
    }
  });

  it.each([[0], [-5], [1.5], [NaN]])("an invalid redondeoCentavos (%s) falls back to the default of 10 pesos", async (redondeoCentavos) => {
    const { f, platos } = await laCarta();
    await f.t.run((ctx) =>
      ctx.db.insert("configuracion", {
        zonaHoraria: "America/Argentina/Buenos_Aires",
        moneda: "ARS",
        redondeoCentavos,
        cierreDia: "04:00",
      }),
    );
    await aplicarVista(f, { porcentaje: 12, categoryId: platos });
    expect(await precios(f)).toMatchObject({ Milanesa: 95000, Bife: 134000 });
  });

  it("does not touch option surcharges (documented: products only)", async () => {
    const { f, milanesa } = await laCarta();
    const g = await f
      .as("dueno")
      .mutation(carta.modifiers.crearGrupo, { productId: milanesa, nombre: "G", obligatorio: false, minimo: 0, maximo: 1 });
    const o = await f.as("dueno").mutation(carta.modifiers.crearOpcion, { groupId: g.id, nombre: "Extra", precioAdicional: 5000 });
    await aplicarVista(f, { porcentaje: 50 });
    expect((await getDoc(f, "modifierOptions", o.id))?.precioAdicional).toBe(5000);
  });
});

describe("S6/S8/S12: invalid mass increases are rejected whole", () => {
  it.each([[0], [-100], [-91], [101], [NaN], [Infinity], [12.345]])(
    "porcentaje %s is INVALID_INPUT (preview and apply) and changes nothing",
    async (porcentaje) => {
      const { f } = await laCarta();
      await expectRejectedUnchanged(f, () => f.as("dueno").query(carta.aumento.vistaPrevia, { porcentaje }), "INVALID_INPUT");
      await expectRejectedUnchanged(f, () => f.as("dueno").mutation(carta.aumento.aplicar, { porcentaje, esperado: [] }), "INVALID_INPUT");
    },
  );

  it("if any product would end at 0 or less the whole increase is INVALID_INPUT: nobody is changed", async () => {
    const { f, platos } = await laCarta();
    await producto(f, platos, { nombre: "Chico", precio: 1000 });
    await expectRejectedUnchanged(f, () => f.as("dueno").mutation(carta.aumento.aplicar, { porcentaje: -90, esperado: [] }), "INVALID_INPUT");
    await expectRejectedUnchanged(f, () => f.as("dueno").query(carta.aumento.vistaPrevia, { porcentaje: -90 }), "INVALID_INPUT");
  });

  it("unknown category is NOT_FOUND", async () => {
    const { f, bebidas, gaseosa } = await laCarta();
    await f.as("dueno").mutation(carta.products.eliminar, { productId: gaseosa });
    await f.as("dueno").mutation(carta.categories.eliminar, { categoryId: bebidas });
    await expectRejectedUnchanged(
      f,
      () => f.as("dueno").mutation(carta.aumento.aplicar, { porcentaje: 5, categoryId: bebidas, esperado: [] }),
      "NOT_FOUND",
    );
  });

  it("the server never takes prices from the client: extra arguments are refused", async () => {
    const { f } = await laCarta();
    await expect(f.as("dueno").mutation(carta.aumento.aplicar, { porcentaje: 12, esperado: [], precios: { x: 1 } })).rejects.toBeDefined();
  });
});

describe("S13: permissions", () => {
  it("mozo, cocina and encargado cannot preview or apply (FORBIDDEN, nothing changes)", async () => {
    const { f } = await laCarta();
    for (const who of ["mozo", "cocina", "encargado"] as const) {
      await expectRejectedUnchanged(f, () => aplicarVista(f, { porcentaje: 12 }, who), "FORBIDDEN", MSG.noPermission);
      await expectRejectedUnchanged(f, () => f.as(who).query(carta.aumento.vistaPrevia, { porcentaje: 12 }), "FORBIDDEN", MSG.noPermission);
    }
  });
});

describe("free dishes (R1)", () => {
  it("stay free and do not block the increase", async () => {
    const { f, platos } = await laCarta();
    await producto(f, platos, { nombre: "Pan", precio: 0 });
    const r = await aplicarVista(f, { porcentaje: 10, categoryId: platos });
    expect(r.cambiados).toBe(2);
    expect((await precios(f)).Pan).toBe(0);
  });
});
