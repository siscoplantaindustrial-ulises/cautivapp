// @vitest-environment edge-runtime
import { describe, expect, it } from "vitest";
import { expectRejectedUnchanged, setup, type Fixture } from "./_test/access.fixture";
import { cartaDePrueba, getOrder, itemsOf, pedidos, type Carta } from "./_test/orders.helper";
import type { Id } from "./_generated/dataModel";

/** cocina-y-barra T1: routing by sector and the order following its items (S3, S8, S16). */

async function mixto(f: Fixture, c: Carta, canal = "mesa") {
  return (
    await f.as("mozo").mutation(pedidos.crear, {
      canal,
      items: [
        { productId: c.milanesa, opciones: [c.jugosa], cantidad: 1 },
        { productId: c.flan, opciones: [], cantidad: 1 },
      ],
    })
  ).id;
}

const preparar = (f: Fixture, itemId: Id<"orderItems">, estado: "en_preparacion" | "listo") =>
  f.as("cocina").mutation(pedidos.prepararItem, { itemId, estado });
const estadoPedido = async (f: Fixture, id: Id<"orders">) => (await getOrder(f, id))?.estado;

describe("S3: ruteo automático de ítems por sector", () => {
  it("an item keeps its product's sectors; a product without sectors routes to barra (L4), on create and on add", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const { id } = await f.as("mozo").mutation(pedidos.crear, {
      canal: "mesa",
      items: [
        { productId: c.milanesa, opciones: [c.jugosa], cantidad: 1 },
        { productId: c.agua, opciones: [], cantidad: 1 },
      ],
    });
    await f.as("mozo").mutation(pedidos.agregarItems, { orderId: id, items: [{ productId: c.agua, opciones: [], cantidad: 2 }] });
    const items = await itemsOf(f, id);
    expect(items.map((i) => [i.nombre, i.sectores])).toEqual([
      ["Milanesa", [c.sectores.cocina]],
      ["Agua", [c.sectores.barra]],
      ["Agua", [c.sectores.barra]],
    ]);
  });

  it("routes to barra even when the barra sector was not seeded yet", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    await f.t.run(async (ctx) => ctx.db.delete(c.sectores.barra));
    const { id } = await f.as("mozo").mutation(pedidos.crear, {
      canal: "takeaway",
      items: [{ productId: c.agua, opciones: [], cantidad: 1 }],
    });
    const [agua] = await itemsOf(f, id);
    const barra = await f.t.run((ctx) =>
      ctx.db
        .query("productionSectors")
        .withIndex("by_nombre", (q) => q.eq("nombre", "barra"))
        .unique(),
    );
    expect(barra).not.toBeNull();
    expect(agua.sectores).toEqual([barra!._id]);
  });
});

describe("S8 (L3): el pedido sigue a sus ítems", () => {
  it("the first item en_preparacion moves a pendiente order to en_preparacion", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await mixto(f, c);
    const [milanesa] = await itemsOf(f, id);
    await preparar(f, milanesa._id, "en_preparacion");
    expect(await estadoPedido(f, id)).toBe("en_preparacion");
  });

  it("an aceptado order also moves to en_preparacion; later items keep it there", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await mixto(f, c, "takeaway");
    await f.as("mozo").mutation(pedidos.atenderPedido, { orderId: id, estado: "aceptado" });
    const [milanesa, flan] = await itemsOf(f, id);
    await preparar(f, milanesa._id, "en_preparacion");
    expect(await estadoPedido(f, id)).toBe("en_preparacion");
    await preparar(f, flan._id, "en_preparacion");
    expect(await estadoPedido(f, id)).toBe("en_preparacion");
  });

  it("S16: the order is listo only when its last item is listo (mixed order, cocina and barra)", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await mixto(f, c);
    const [milanesa, flan] = await itemsOf(f, id);
    await preparar(f, milanesa._id, "en_preparacion");
    await preparar(f, milanesa._id, "listo");
    expect(await estadoPedido(f, id)).toBe("en_preparacion");
    await preparar(f, flan._id, "en_preparacion");
    await preparar(f, flan._id, "listo");
    expect(await estadoPedido(f, id)).toBe("listo");
  });

  it("an item already delivered counts as done", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await mixto(f, c);
    const [milanesa, flan] = await itemsOf(f, id);
    await preparar(f, flan._id, "en_preparacion");
    await preparar(f, flan._id, "listo");
    await f.as("mozo").mutation(pedidos.entregarItem, { itemId: flan._id });
    expect(await estadoPedido(f, id)).toBe("en_preparacion");
    await preparar(f, milanesa._id, "en_preparacion");
    await preparar(f, milanesa._id, "listo");
    expect(await estadoPedido(f, id)).toBe("listo");
  });

  it("S16: a voided item does not count for listo; voiding the last pending item makes the order listo", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await mixto(f, c);
    const [milanesa, flan] = await itemsOf(f, id);
    await f.as("encargado").mutation(pedidos.anularItem, { itemId: milanesa._id, motivo: "Sin stock" });
    expect(await estadoPedido(f, id)).toBe("pendiente");
    await preparar(f, flan._id, "en_preparacion");
    await preparar(f, flan._id, "listo");
    expect(await estadoPedido(f, id)).toBe("listo");

    const otro = await mixto(f, c);
    const [m2, f2] = await itemsOf(f, otro);
    await preparar(f, m2._id, "en_preparacion");
    await preparar(f, m2._id, "listo");
    expect(await estadoPedido(f, otro)).toBe("en_preparacion");
    await f.as("encargado").mutation(pedidos.anularItem, { itemId: f2._id, motivo: "Se arrepintió" });
    expect(await estadoPedido(f, otro)).toBe("listo");
  });

  it("voiding a pending item while nothing was prepared leaves the order as it is", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await mixto(f, c);
    const [milanesa] = await itemsOf(f, id);
    await f.as("encargado").mutation(pedidos.anularItem, { itemId: milanesa._id, motivo: "Error de carga" });
    expect(await estadoPedido(f, id)).toBe("pendiente");
  });

  it("S13: an invalid item transition is rejected and neither item nor order changes", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await mixto(f, c);
    const [milanesa] = await itemsOf(f, id);
    // pendiente → listo is valid since usabilidad S4; going back from listo is not.
    await preparar(f, milanesa._id, "listo");
    const antes = await estadoPedido(f, id);
    await expectRejectedUnchanged(f, () => preparar(f, milanesa._id, "en_preparacion"), "INVALID_TRANSITION");
    expect(await estadoPedido(f, id)).toBe(antes);
  });
});
