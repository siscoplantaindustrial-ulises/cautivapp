// @vitest-environment edge-runtime
import { afterEach, describe, expect, it, vi } from "vitest";
import { MSG, expectRejectedUnchanged, setup, type Fixture } from "./_test/access.fixture";
import { carta } from "./_test/carta.helper";
import { cartaDePrueba, itemsOf, getOrder, ordersOf, pedidos } from "./_test/orders.helper";
import { productoTieneVentas } from "./_lib/ventas";
import type { Id } from "./_generated/dataModel";

afterEach(() => vi.useRealTimers());

const MSGS = {
  sinItems: "El pedido tiene que tener al menos un ítem.",
  cantidad: "La cantidad tiene que ser un número entero de 1 a 99.",
  notas: "Las notas tienen hasta 140 caracteres.",
};

async function crearMilanesa(f: Fixture, c: Awaited<ReturnType<typeof cartaDePrueba>>, extra: Record<string, unknown> = {}) {
  return (
    await f.as("mozo").mutation(pedidos.crear, {
      canal: "mesa",
      items: [{ productId: c.milanesa, opciones: [c.jugosa], cantidad: 1, ...extra }],
    })
  ).id;
}

/** Rejected by the argument validator (no ConvexError code) and nothing stored. */
async function expectValidatorRejects(f: Fixture, call: () => Promise<unknown>, field: string) {
  const before = await f.snapshot();
  await expect(call()).rejects.toThrow(field);
  expect(await f.snapshot()).toEqual(before);
}

describe("S6/S10: crear pedido con ítems y variantes; cada ítem guarda un snapshot", () => {
  it("stores the order and items with name, description, variants and the price of the moment", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const { id } = await f.as("mozo").mutation(pedidos.crear, {
      canal: "mesa",
      items: [
        { productId: c.milanesa, opciones: [c.cocida, c.queso, c.huevo], cantidad: 2, notas: "  sin sal  " },
        { productId: c.flan, opciones: [], cantidad: 1 },
      ],
    });
    const order = await getOrder(f, id);
    expect(order).toMatchObject({ canal: "mesa", estado: "pendiente", creadoPor: f.users.mozo });
    const items = await itemsOf(f, id);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      orderId: id,
      productId: c.milanesa,
      nombre: "Milanesa",
      descripcion: "Con papas fritas",
      variantes: [
        { grupoId: c.punto, grupo: "Punto", opcionId: c.cocida, opcion: "Cocida", precioAdicional: 0 },
        { grupoId: c.extras, grupo: "Extras", opcionId: c.queso, opcion: "Queso", precioAdicional: 50000 },
        { grupoId: c.extras, grupo: "Extras", opcionId: c.huevo, opcion: "Huevo", precioAdicional: 30000 },
      ],
      precioUnitario: 930000,
      cantidad: 2,
      notas: "sin sal",
      sectores: [c.sectores.cocina],
      estadoPreparacion: "pendiente",
      anulado: false,
    });
    expect(items[1]).toMatchObject({ nombre: "Flan", variantes: [], precioUnitario: 300000, cantidad: 1, sectores: [c.sectores.barra] });
    expect(items[1].descripcion).toBeUndefined();
    expect(items[1].notas).toBeUndefined();
  });

  it("accepts every canal", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    for (const canal of ["mesa", "takeaway", "vianda"]) {
      const { id } = await f.as("encargado").mutation(pedidos.crear, { canal, items: [{ productId: c.agua, opciones: [], cantidad: 1 }] });
      expect((await getOrder(f, id))?.canal).toBe(canal);
    }
  });

  it("S21: a price in the payload is rejected and nothing is stored", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    await expectValidatorRejects(
      f,
      () => f.as("mozo").mutation(pedidos.crear, { canal: "mesa", items: [{ productId: c.agua, opciones: [], cantidad: 1, precio: 1 }] }),
      "precio",
    );
    await expectValidatorRejects(
      f,
      () => f.as("mozo").mutation(pedidos.crear, { canal: "mesa", total: 1, items: [{ productId: c.agua, opciones: [], cantidad: 1 }] }),
      "total",
    );
  });

  it("S21: a later price change does not alter the stored item price", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await crearMilanesa(f, c);
    await f.as("dueno").mutation(carta.products.actualizar, { productId: c.milanesa, versionVista: 1, precio: 990000, nombre: "Milanesa XL" });
    expect((await itemsOf(f, id))[0]).toMatchObject({ nombre: "Milanesa", precioUnitario: 850000 });
  });
});

describe("S15/S19: productos inactivos o agotados", () => {
  it("an inactive product is rejected naming the item; nothing is stored", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    await f.as("dueno").mutation(carta.products.setActivo, { productId: c.flan, activo: false });
    await expectRejectedUnchanged(
      f,
      () => f.as("mozo").mutation(pedidos.crear, { canal: "mesa", items: [{ productId: c.flan, opciones: [], cantidad: 1 }] }),
      "CONFLICT",
      '"Flan" no está disponible.',
    );
  });

  it("a product of an inactive category is rejected too", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    await f.as("dueno").mutation(carta.categories.setActiva, { categoryId: c.cat, activa: false });
    await expectRejectedUnchanged(
      f,
      () => f.as("mozo").mutation(pedidos.crear, { canal: "mesa", items: [{ productId: c.agua, opciones: [], cantidad: 1 }] }),
      "CONFLICT",
      '"Agua" no está disponible.',
    );
  });

  it("S19: sold out between building and confirming → the order fails naming that item", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    await f.as("cocina").mutation(carta.disponibilidad.marcarAgotado, { productId: c.flan, hastaNuevoAviso: false });
    await expectRejectedUnchanged(
      f,
      () =>
        f.as("mozo").mutation(pedidos.crear, {
          canal: "mesa",
          items: [
            { productId: c.milanesa, opciones: [c.jugosa], cantidad: 1 },
            { productId: c.flan, opciones: [], cantidad: 1 },
          ],
        }),
      "CONFLICT",
      '"Flan" está agotado.',
    );
    expect((await ordersOf(f)).orders).toHaveLength(0);
  });

  it("an inactive option is rejected", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    await f.as("dueno").mutation(carta.modifiers.setOpcionActiva, { optionId: c.queso, activa: false });
    await expectRejectedUnchanged(f, () => crearMilanesa(f, c, { opciones: [c.jugosa, c.queso] }), "INVALID_INPUT");
  });
});

describe("S16: validaciones", () => {
  it("cantidad is an integer from 1 to 99", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    for (const cantidad of [0, 100, 1.5, -1]) {
      await expectRejectedUnchanged(f, () => crearMilanesa(f, c, { cantidad }), "INVALID_INPUT", MSGS.cantidad);
    }
    const a = await crearMilanesa(f, c, { cantidad: 1 });
    const b = await crearMilanesa(f, c, { cantidad: 99 });
    expect((await itemsOf(f, a))[0].cantidad).toBe(1);
    expect((await itemsOf(f, b))[0].cantidad).toBe(99);
  });

  it("notas up to 140 characters; blank notas are not stored", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    await expectRejectedUnchanged(f, () => crearMilanesa(f, c, { notas: "x".repeat(141) }), "INVALID_INPUT", MSGS.notas);
    const a = await crearMilanesa(f, c, { notas: "x".repeat(140) });
    const b = await crearMilanesa(f, c, { notas: "   " });
    expect((await itemsOf(f, a))[0].notas).toBe("x".repeat(140));
    expect((await itemsOf(f, b))[0].notas).toBeUndefined();
  });

  it("variants follow each group's minimum and maximum", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    await expectRejectedUnchanged(f, () => crearMilanesa(f, c, { opciones: [] }), "INVALID_INPUT", 'Faltan elegir variantes de "Milanesa".');
    await expectRejectedUnchanged(f, () => crearMilanesa(f, c, { opciones: [c.jugosa, c.cocida] }), "INVALID_INPUT");
    await expectRejectedUnchanged(f, () => crearMilanesa(f, c, { opciones: [c.jugosa, c.jugosa] }), "INVALID_INPUT");
    await expectRejectedUnchanged(
      f,
      () => f.as("mozo").mutation(pedidos.crear, { canal: "mesa", items: [{ productId: c.agua, opciones: [c.queso], cantidad: 1 }] }),
      "INVALID_INPUT",
    );
  });

  it("an order needs at least one item", async () => {
    const f = await setup();
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(pedidos.crear, { canal: "mesa", items: [] }), "INVALID_INPUT", MSGS.sinItems);
  });
});

describe("S17: permisos", () => {
  it("without orders.create (cocina) → FORBIDDEN, nothing changes", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    await expectRejectedUnchanged(
      f,
      () => f.as("cocina").mutation(pedidos.crear, { canal: "mesa", items: [{ productId: c.agua, opciones: [], cantidad: 1 }] }),
      "FORBIDDEN",
      MSG.noPermission,
    );
  });
});

describe("S24: productoTieneVentas answers from orderItems", () => {
  it("true only for a product with order items; deleting it soft-deletes, the other hard-deletes", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    await crearMilanesa(f, c);
    const ventas = (id: Id<"products">) => f.t.run((ctx) => productoTieneVentas(ctx, id));
    expect(await ventas(c.milanesa)).toBe(true);
    expect(await ventas(c.flan)).toBe(false);
    await f.as("dueno").mutation(carta.products.eliminar, { productId: c.milanesa });
    expect(await f.t.run((ctx) => ctx.db.get(c.milanesa))).toMatchObject({ eliminada: true });
    await f.as("dueno").mutation(carta.products.eliminar, { productId: c.flan });
    expect(await f.t.run((ctx) => ctx.db.get(c.flan))).toBeNull();
  });
});
