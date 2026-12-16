// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { expectRejectedUnchanged, setup, type Fixture } from "./_test/access.fixture";
import { auditRows, carta, categoria, getDoc, producto } from "./_test/carta.helper";
import { cartaDePrueba, pedidos } from "./_test/orders.helper";

/** eliminar-entidades T2 (S1-S3, S5, S6): Eliminar for products (soft with sales) and categories (soft when only deleted products remain). */

type Args = Record<string, unknown>;
const pubCarta = makeFunctionReference<"query", Args, { nombre: string; productos: { nombre: string }[] }[]>("cartaPublica:carta");
const pubPlato = makeFunctionReference<"query", Args, unknown>("cartaPublica:plato");
const vrAbrir = makeFunctionReference<"mutation", Args, unknown>("ventaRapida:abrir");
const vrAgregar = makeFunctionReference<"mutation", Args, unknown>("ventaRapida:agregar");
const vrCarta = makeFunctionReference<"query", Args, { nombre: string; productos: { nombre: string }[] }[]>("ventaRapida:carta");
const promoPrevia = makeFunctionReference<"query", Args, unknown>("promos:vistaPreviaPromo");
const promoCrear = makeFunctionReference<"mutation", Args, unknown>("promos:crear");
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(Date.UTC(2026, 10, 19, 15, 0));
});
afterEach(() => vi.useRealTimers());
const dueno = (f: Fixture) => f.as("dueno");

/** A product with a real sale (order item), then deleted: soft path. */
async function eliminadoConVentas() {
  const f = await setup();
  const c = await cartaDePrueba(f);
  const { id: orderId } = await dueno(f).mutation(pedidos.crear, { canal: "mesa", items: [{ productId: c.flan, opciones: [], cantidad: 1 }] });
  await dueno(f).mutation(carta.products.eliminar, { productId: c.flan });
  return { f, c, orderId };
}

describe("products.eliminar: hard without sales, soft with sales", () => {
  it("with sales keeps the row, groups and photo marker, marks who/when and audits products.delete", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    await dueno(f).mutation(pedidos.crear, { canal: "mesa", items: [{ productId: c.milanesa, opciones: [c.jugosa], cantidad: 1 }] });
    await dueno(f).mutation(carta.products.eliminar, { productId: c.milanesa });
    const row = await getDoc(f, "products", c.milanesa);
    expect(row).toMatchObject({ eliminada: true, eliminadaPor: f.users.dueno });
    expect(typeof row?.eliminadaEn).toBe("number");
    const left = await f.t.run(async (ctx) => [
      (await ctx.db.query("modifierGroups").collect()).length,
      (await ctx.db.query("modifierOptions").collect()).length,
    ]);
    expect(left).toEqual([2, 4]);
    const rows = (await auditRows(f)).filter((r) => r.accion === "products.delete");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ entidad: "products", entidadId: c.milanesa, userId: f.users.dueno, despues: null });
  });

  it("without sales hard-deletes and still audits products.delete", async () => {
    const f = await setup();
    const id = await producto(f, await categoria(f));
    await dueno(f).mutation(carta.products.eliminar, { productId: id });
    expect(await getDoc(f, "products", id)).toBeNull();
    const rows = (await auditRows(f)).filter((r) => r.accion === "products.delete");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ entidad: "products", entidadId: id, despues: null });
  });

  it("a deleted product is NOT_FOUND on delete, edit, setActivo, availability and modifiers, leaving data unchanged", async () => {
    const { f, c } = await eliminadoConVentas();
    const calls = [
      () => dueno(f).mutation(carta.products.eliminar, { productId: c.flan }),
      () => dueno(f).mutation(carta.products.actualizar, { productId: c.flan, versionVista: 1, nombre: "X" }),
      () => dueno(f).mutation(carta.products.setActivo, { productId: c.flan, activo: false }),
      () => dueno(f).mutation(carta.disponibilidad.marcarAgotado, { productId: c.flan, hastaNuevoAviso: true }),
      () => dueno(f).mutation(carta.modifiers.crearGrupo, { productId: c.flan, nombre: "G", obligatorio: false, minimo: 0, maximo: 1 }),
      () => dueno(f).query(carta.modifiers.listarPorProducto, { productId: c.flan }),
    ];
    for (const call of calls) await expectRejectedUnchanged(f, call, "NOT_FOUND");
  });

  it("is excluded from the admin list, the public carta, the venta rápida grid and the mass increase", async () => {
    const { f, c } = await eliminadoConVentas();
    expect((await dueno(f).query(carta.products.listar, {})).map((p) => p.nombre).sort()).toEqual(["Agua", "Milanesa"]);
    expect((await dueno(f).query(carta.products.listar, { categoryId: c.cat })).map((p) => p.nombre).sort()).toEqual(["Agua", "Milanesa"]);
    expect((await f.t.query(pubCarta, {}))[0].productos.map((p) => p.nombre).sort()).toEqual(["Agua", "Milanesa"]);
    expect(await f.t.query(pubPlato, { productId: c.flan })).toBeNull();
    await dueno(f).mutation(vrAbrir, {});
    expect((await dueno(f).query(vrCarta, {}))[0].productos.map((p) => p.nombre).sort()).toEqual(["Agua", "Milanesa"]);
    const preview = await dueno(f).query(carta.aumento.vistaPrevia, { porcentaje: 10 });
    expect(preview.map((r) => r.nombre).sort()).toEqual(["Agua", "Milanesa"]);
    const flanAntes = (await getDoc(f, "products", c.flan))!.precio;
    await dueno(f).mutation(carta.aumento.aplicar, { porcentaje: 10, esperado: preview.map((r) => ({ productId: r.productId, precioAntes: r.precioAntes })) });
    expect((await getDoc(f, "products", c.flan))!.precio).toBe(flanAntes);
  });

  it("cannot be sold or put in a promo; the past order still shows it", async () => {
    const { f, c, orderId } = await eliminadoConVentas();
    const antes = await f.snapshot();
    await expect(dueno(f).mutation(pedidos.crear, { canal: "mesa", items: [{ productId: c.flan, opciones: [], cantidad: 1 }] })).rejects.toThrow();
    expect(await f.snapshot()).toEqual(antes);
    await dueno(f).mutation(vrAbrir, {});
    await expectRejectedUnchanged(f, () => dueno(f).mutation(vrAgregar, { productId: c.flan }), "NOT_FOUND", "Ese producto no está en la carta.");
    const promo = {
      nombre: "P", tipo: "porcentaje", valor: 20, alcance: "producto", productIds: [c.flan],
      vigenciaDesde: "2026-11-01", vigenciaHasta: "2026-11-30", dias: [2], horaDesde: "20:00", horaHasta: "23:00",
    };
    await expectRejectedUnchanged(f, () => dueno(f).mutation(promoCrear, promo), "INVALID_INPUT", "Alguno de los productos no existe.");
    await expectRejectedUnchanged(f, () => dueno(f).query(promoPrevia, promo), "INVALID_INPUT", "Alguno de los productos no existe.");
    const pedido = await dueno(f).query(pedidos.obtener, { orderId });
    expect(pedido.items.map((i) => i.nombre)).toEqual(["Flan"]);
  });

  it("a product in a live promo still cannot be deleted (CONFLICT, unchanged)", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    await dueno(f).mutation(pedidos.crear, { canal: "mesa", items: [{ productId: c.flan, opciones: [], cantidad: 1 }] });
    await dueno(f).mutation(promoCrear, {
      nombre: "P", tipo: "porcentaje", valor: 20, alcance: "producto", productIds: [c.flan],
      vigenciaDesde: "2026-11-01", vigenciaHasta: "2026-11-30", dias: [2], horaDesde: "20:00", horaHasta: "23:00",
    });
    await expectRejectedUnchanged(f, () => dueno(f).mutation(carta.products.eliminar, { productId: c.flan }), "CONFLICT", "Este producto está en la promo \"P\". Sacalo de la promo o eliminá la promo antes de borrarlo.");
  });

  it("reorder ignores deleted products", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    await dueno(f).mutation(pedidos.crear, { canal: "mesa", items: [{ productId: c.flan, opciones: [], cantidad: 1 }] });
    await dueno(f).mutation(carta.products.eliminar, { productId: c.flan });
    await dueno(f).mutation(carta.products.reordenar, { categoryId: c.cat, ids: [c.agua, c.milanesa] });
    expect((await dueno(f).query(carta.products.listar, { categoryId: c.cat })).map((p) => p.nombre)).toEqual(["Agua", "Milanesa"]);
  });
});

describe("categories.eliminar with soft-deleted products", () => {
  async function conProductoEliminado(conVentas: boolean) {
    const f = await setup();
    const cat = await categoria(f, "Postres");
    const p = await producto(f, cat, { nombre: "Flan" });
    if (conVentas) {
      await dueno(f).mutation(pedidos.crear, { canal: "mesa", items: [{ productId: p, opciones: [], cantidad: 1 }] });
    }
    await dueno(f).mutation(carta.products.eliminar, { productId: p });
    return { f, cat, p };
  }

  it("only soft-deleted products: soft-deletes the category, audits categories.delete and hides it everywhere", async () => {
    const { f, cat } = await conProductoEliminado(true);
    const otra = await categoria(f, "Otra");
    await dueno(f).mutation(carta.categories.eliminar, { categoryId: cat });
    expect(await getDoc(f, "categories", cat)).toMatchObject({ eliminada: true, eliminadaPor: f.users.dueno });
    const rows = (await auditRows(f)).filter((r) => r.accion === "categories.delete");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ entidad: "categories", entidadId: cat, despues: null });
    expect((await dueno(f).query(carta.categories.listar, {})).map((x) => x._id)).toEqual([otra]);
    expect(await dueno(f).query(carta.products.listar, {})).toEqual([]);
    expect(await f.t.query(pubCarta, {})).toEqual([]);
    // reorder only sees the live categories; the deleted one is NOT_FOUND to everything else
    await dueno(f).mutation(carta.categories.reordenar, { ids: [otra] });
    await expectRejectedUnchanged(f, () => dueno(f).mutation(carta.categories.eliminar, { categoryId: cat }), "NOT_FOUND");
    await expectRejectedUnchanged(f, () => dueno(f).mutation(carta.categories.setActiva, { categoryId: cat, activa: true }), "NOT_FOUND");
    await expectRejectedUnchanged(f, () => dueno(f).mutation(carta.categories.actualizar, { categoryId: cat, versionVista: 1, nombre: "X" }), "NOT_FOUND");
    await expectRejectedUnchanged(f, () => dueno(f).mutation(carta.products.crear, { categoryId: cat, nombre: "X", precio: 1000, etiquetas: [], sectores: [] }), "NOT_FOUND");
    await expectRejectedUnchanged(f, () => dueno(f).query(carta.aumento.vistaPrevia, { porcentaje: 10, categoryId: cat }), "NOT_FOUND");
  });

  it("with a live product alongside the deleted one: CONFLICT and nothing changes", async () => {
    const { f, cat } = await conProductoEliminado(true);
    await producto(f, cat, { nombre: "Vivo" });
    await expectRejectedUnchanged(f, () => dueno(f).mutation(carta.categories.eliminar, { categoryId: cat }), "CONFLICT");
  });

  it("with no products at all it is hard-deleted (and audited)", async () => {
    const f = await setup();
    const cat = await categoria(f, "Vacía");
    await dueno(f).mutation(carta.categories.eliminar, { categoryId: cat });
    expect(await getDoc(f, "categories", cat)).toBeNull();
    expect((await auditRows(f)).filter((r) => r.accion === "categories.delete")).toHaveLength(1);
  });

  it("a name of a deleted category can be created again", async () => {
    const { f, cat } = await conProductoEliminado(true);
    await dueno(f).mutation(carta.categories.eliminar, { categoryId: cat });
    const again = await categoria(f, "Postres");
    expect(again).not.toBe(cat);
  });

  it("a product in a live promo's category still blocks (promo guard stays)", async () => {
    const { f, cat } = await conProductoEliminado(true);
    await dueno(f).mutation(promoCrear, {
      nombre: "P", tipo: "porcentaje", valor: 20, alcance: "categoria", categoryIds: [cat],
      vigenciaDesde: "2026-11-01", vigenciaHasta: "2026-11-30", dias: [2], horaDesde: "20:00", horaHasta: "23:00",
    });
    await expectRejectedUnchanged(f, () => dueno(f).mutation(carta.categories.eliminar, { categoryId: cat }), "CONFLICT", "Esta categoría está en la promo \"P\". Sacala de la promo o eliminá la promo antes de borrarla.");
  });
});

