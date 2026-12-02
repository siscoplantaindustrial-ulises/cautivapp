// @vitest-environment edge-runtime
import { afterEach, describe, expect, it } from "vitest";
import { setCobrosOverrideForTest } from "./_lib/cobros";
import { MSG, expectRejectedUnchanged, setup, type Fixture, type UserKey } from "./_test/access.fixture";
import { carta } from "./_test/carta.helper";
import { cartaDePrueba, getOrder, itemsOf, pedidos, type Carta } from "./_test/orders.helper";
import type { Id } from "./_generated/dataModel";

const NO_ADMITE = "El pedido ya no admite ítems.";
const SOLO_MESA = "Solo los pedidos de mesa admiten ítems nuevos.";

async function nuevo(f: Fixture, c: Carta, canal = "mesa") {
  return (
    await f.as("mozo").mutation(pedidos.crear, {
      canal,
      items: [
        { productId: c.milanesa, opciones: [c.jugosa, c.queso], cantidad: 2 },
        { productId: c.flan, opciones: [], cantidad: 1 },
      ],
    })
  ).id;
}

/** The floor (`orders.create`) accepts and delivers; the kitchen (`orders.prepare`) prepares. */
const COCINA = ["en_preparacion", "listo"];
const estado = (f: Fixture, who: UserKey, orderId: Id<"orders">, e: string) =>
  f.as(who).mutation(COCINA.includes(e) ? pedidos.prepararPedido : pedidos.atenderPedido, { orderId, estado: e });
const estadoItem = (f: Fixture, who: UserKey, itemId: Id<"orderItems">, e: string) =>
  e === "entregado"
    ? f.as(who).mutation(pedidos.entregarItem, { itemId })
    : f.as(who).mutation(pedidos.prepararItem, { itemId, estado: e });

describe("S7: agregar ítems a un pedido abierto (mesa)", () => {
  it("appends server-priced items while the order is pendiente, aceptado or en_preparacion", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await nuevo(f, c);
    await f.as("mozo").mutation(pedidos.agregarItems, { orderId: id, items: [{ productId: c.agua, opciones: [], cantidad: 3 }] });
    await estado(f, "mozo", id, "aceptado");
    await f.as("mozo").mutation(pedidos.agregarItems, { orderId: id, items: [{ productId: c.agua, opciones: [], cantidad: 1 }] });
    await estado(f, "cocina", id, "en_preparacion");
    await f.as("encargado").mutation(pedidos.agregarItems, {
      orderId: id,
      items: [{ productId: c.milanesa, opciones: [c.cocida], cantidad: 1, notas: "bien cocida" }],
    });
    const items = await itemsOf(f, id);
    expect(items.map((i) => [i.nombre, i.cantidad, i.precioUnitario, i.estadoPreparacion])).toEqual([
      ["Milanesa", 2, 900000, "pendiente"],
      ["Flan", 1, 300000, "pendiente"],
      ["Agua", 3, 150000, "pendiente"],
      ["Agua", 1, 150000, "pendiente"],
      ["Milanesa", 1, 850000, "pendiente"],
    ]);
    expect(items[4].notas).toBe("bien cocida");
  });

  it("a listo, entregado or cancelled order no longer accepts items", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await nuevo(f, c);
    await estado(f, "mozo", id, "aceptado");
    await estado(f, "cocina", id, "en_preparacion");
    await estado(f, "cocina", id, "listo");
    const agregar = () => f.as("mozo").mutation(pedidos.agregarItems, { orderId: id, items: [{ productId: c.agua, opciones: [], cantidad: 1 }] });
    await expectRejectedUnchanged(f, agregar, "CONFLICT", NO_ADMITE);
    await estado(f, "mozo", id, "entregado");
    await expectRejectedUnchanged(f, agregar, "CONFLICT", NO_ADMITE);
  });

  it("only mesa orders accept new items", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    for (const canal of ["takeaway", "vianda"]) {
      const id = await nuevo(f, c, canal);
      await expectRejectedUnchanged(
        f,
        () => f.as("mozo").mutation(pedidos.agregarItems, { orderId: id, items: [{ productId: c.agua, opciones: [], cantidad: 1 }] }),
        "CONFLICT",
        SOLO_MESA,
      );
    }
  });

  it("validates new items like a new order (sold out names the item, no partial write)", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await nuevo(f, c);
    await f.as("cocina").mutation(carta.disponibilidad.marcarAgotado, { productId: c.flan, hastaNuevoAviso: true });
    await expectRejectedUnchanged(
      f,
      () =>
        f.as("mozo").mutation(pedidos.agregarItems, {
          orderId: id,
          items: [
            { productId: c.agua, opciones: [], cantidad: 1 },
            { productId: c.flan, opciones: [], cantidad: 1 },
          ],
        }),
      "CONFLICT",
      '"Flan" está agotado.',
    );
    await expectRejectedUnchanged(
      f,
      () => f.as("mozo").mutation(pedidos.agregarItems, { orderId: id, items: [{ productId: c.agua, opciones: [], cantidad: 0 }] }),
      "INVALID_INPUT",
      "La cantidad tiene que ser un número entero de 1 a 99.",
    );
    await expectRejectedUnchanged(
      f,
      () => f.as("mozo").mutation(pedidos.agregarItems, { orderId: id, items: [] }),
      "INVALID_INPUT",
      "El pedido tiene que tener al menos un ítem.",
    );
  });

  it("without orders.create (cocina) → FORBIDDEN, nothing changes", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await nuevo(f, c);
    await expectRejectedUnchanged(
      f,
      () => f.as("cocina").mutation(pedidos.agregarItems, { orderId: id, items: [{ productId: c.agua, opciones: [], cantidad: 1 }] }),
      "FORBIDDEN",
      MSG.noPermission,
    );
  });
});

describe("S18: transiciones del pedido", () => {
  it("pendiente → aceptado → en_preparacion → listo → entregado, each by its permission", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await nuevo(f, c);
    const pasos: [UserKey, string][] = [
      ["mozo", "aceptado"],
      ["cocina", "en_preparacion"],
      ["cocina", "listo"],
      ["mozo", "entregado"],
    ];
    for (const [who, e] of pasos) {
      await estado(f, who, id, e);
      expect((await getOrder(f, id))?.estado).toBe(e);
    }
  });

  it("S21: entregado → en_preparacion is rejected (INVALID_TRANSITION, nothing changes)", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await nuevo(f, c);
    for (const [who, e] of [["mozo", "aceptado"], ["cocina", "en_preparacion"], ["cocina", "listo"], ["mozo", "entregado"]] as const) {
      await estado(f, who, id, e);
    }
    await expectRejectedUnchanged(f, () => estado(f, "encargado", id, "en_preparacion"), "INVALID_TRANSITION");
  });

  it("no skipping or going back unless the canal allows it", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await nuevo(f, c);
    await expectRejectedUnchanged(f, () => estado(f, "encargado", id, "listo"), "INVALID_TRANSITION");
    await expectRejectedUnchanged(f, () => estado(f, "encargado", id, "entregado"), "INVALID_TRANSITION");
    await estado(f, "mozo", id, "aceptado");
    await expectRejectedUnchanged(f, () => estado(f, "encargado", id, "aceptado"), "INVALID_TRANSITION");
    await expectRejectedUnchanged(f, () => estado(f, "encargado", id, "listo"), "INVALID_TRANSITION");
  });

  it("vianda may jump aceptado → listo", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await nuevo(f, c, "vianda");
    await estado(f, "encargado", id, "aceptado");
    await estado(f, "cocina", id, "listo");
    expect((await getOrder(f, id))?.estado).toBe("listo");
  });

  it("each target needs its permission (FORBIDDEN, nothing changes)", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await nuevo(f, c);
    await expectRejectedUnchanged(f, () => estado(f, "cocina", id, "aceptado"), "FORBIDDEN", MSG.noPermission);
    await estado(f, "mozo", id, "aceptado");
    await expectRejectedUnchanged(f, () => estado(f, "mozo", id, "en_preparacion"), "FORBIDDEN", MSG.noPermission);
  });

  it("cancelado and pendiente are not targets; each mutation takes only its own targets", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await nuevo(f, c);
    const llamadas = [
      () => f.as("dueno").mutation(pedidos.atenderPedido, { orderId: id, estado: "cancelado" }),
      () => f.as("dueno").mutation(pedidos.atenderPedido, { orderId: id, estado: "pendiente" }),
      () => f.as("dueno").mutation(pedidos.atenderPedido, { orderId: id, estado: "listo" }),
      () => f.as("dueno").mutation(pedidos.prepararPedido, { orderId: id, estado: "cancelado" }),
      () => f.as("dueno").mutation(pedidos.prepararPedido, { orderId: id, estado: "aceptado" }),
    ];
    for (const llamada of llamadas) {
      const before = await f.snapshot();
      await expect(llamada()).rejects.toThrow("Validator error");
      expect(await f.snapshot()).toEqual(before);
    }
  });
});

describe("S18: transiciones del ítem", () => {
  it("pendiente → en_preparacion → listo (orders.prepare) → entregado (orders.create)", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await nuevo(f, c);
    const [item] = await itemsOf(f, id);
    await estadoItem(f, "cocina", item._id, "en_preparacion");
    await estadoItem(f, "cocina", item._id, "listo");
    await estadoItem(f, "mozo", item._id, "entregado");
    expect((await itemsOf(f, id))[0].estadoPreparacion).toBe("entregado");
    expect((await itemsOf(f, id))[1].estadoPreparacion).toBe("pendiente");
  });

  it("invalid item transitions and missing permissions are rejected, nothing changes", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await nuevo(f, c);
    const [item] = await itemsOf(f, id);
    await expectRejectedUnchanged(f, () => estadoItem(f, "encargado", item._id, "entregado"), "INVALID_TRANSITION"); // S4 (usabilidad): pendiente → listo is valid now; skipping to entregado is not
    await expectRejectedUnchanged(f, () => estadoItem(f, "mozo", item._id, "en_preparacion"), "FORBIDDEN", MSG.noPermission);
    await estadoItem(f, "cocina", item._id, "en_preparacion");
    await estadoItem(f, "cocina", item._id, "listo");
    await estadoItem(f, "mozo", item._id, "entregado");
    await expectRejectedUnchanged(f, () => estadoItem(f, "encargado", item._id, "en_preparacion"), "INVALID_TRANSITION");
    const before = await f.snapshot();
    await expect(f.as("dueno").mutation(pedidos.prepararItem, { itemId: item._id, estado: "pendiente" })).rejects.toThrow("Validator error");
    expect(await f.snapshot()).toEqual(before);
  });
});

describe("S8/S17: consultar el pedido y sus totales; cocina sin montos", () => {
  it("staff with orders.create sees amounts and totals", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await nuevo(f, c);
    const p = await f.as("mozo").query(pedidos.obtener, { orderId: id });
    expect(p).toMatchObject({ _id: id, canal: "mesa", estado: "pendiente", motivoCancelacion: null });
    expect(p.items[0]).toMatchObject({
      nombre: "Milanesa",
      variantes: [
        { grupo: "Punto", opcion: "Jugosa", precioAdicional: 0 },
        { grupo: "Extras", opcion: "Queso", precioAdicional: 50000 },
      ],
      cantidad: 2,
      precioUnitario: 900000,
      subtotal: 1800000,
    });
    // 2 × 9.000 + 3.000 = 21.000; no discounts or payments yet (L2, L3).
    expect(p.totales).toEqual({ consumo: 2100000, descuentos: 0, total: 2100000, cobrado: 0, devuelto: 0, saldo: 2100000 });
  });

  it("cocina (orders.read, orders.prepare) sees the order without any amount", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await nuevo(f, c);
    const p = await f.as("cocina").query(pedidos.obtener, { orderId: id });
    expect(p).not.toHaveProperty("totales");
    expect(p.items[0]).toEqual({
      _id: expect.any(String),
      nombre: "Milanesa",
      descripcion: "Con papas fritas",
      variantes: [
        { grupo: "Punto", opcion: "Jugosa" },
        { grupo: "Extras", opcion: "Queso" },
      ],
      cantidad: 2,
      notas: null,
      sectores: [c.sectores.cocina],
      estadoPreparacion: "pendiente",
      anulado: false,
      motivoAnulacion: null,
    });
  });

  it("S21: a later price change does not alter the order total", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await nuevo(f, c);
    await f.as("dueno").mutation(carta.products.actualizar, { productId: c.flan, versionVista: 1, precio: 999900 });
    await f.as("dueno").mutation(carta.modifiers.actualizarOpcion, { optionId: c.queso, versionVista: 1, precioAdicional: 99900 });
    expect((await f.as("mozo").query(pedidos.obtener, { orderId: id })).totales).toMatchObject({ consumo: 2100000, total: 2100000 });
  });

  it("an unknown order is NOT_FOUND", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await nuevo(f, c);
    await f.t.run((ctx) => ctx.db.delete(id));
    await expectRejectedUnchanged(f, () => f.as("mozo").query(pedidos.obtener, { orderId: id }), "NOT_FOUND");
  });
});

describe("S8: cobrado y saldo come from the payments hook (L3)", () => {
  afterEach(() => setCobrosOverrideForTest({}));

  it("saldo keeps consumo − descuentos = cobrado − devuelto + saldo", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await nuevo(f, c);
    setCobrosOverrideForTest({ cobrosDelPedido: async () => ({ cobrado: 1500000, devuelto: 300000 }) });
    const t = (await f.as("encargado").query(pedidos.obtener, { orderId: id })).totales as Record<string, number>;
    expect(t).toEqual({ consumo: 2100000, descuentos: 0, total: 2100000, cobrado: 1500000, devuelto: 300000, saldo: 900000 });
    expect(t.consumo - t.descuentos).toBe(t.cobrado - t.devuelto + t.saldo);
  });
});

describe("viandas: generic order mutations do not act on vianda orders (cupo release)", () => {
  const GESTIONAR = "Los pedidos de viandas se gestionan desde Viandas.";

  /** An accepted vianda order with its snapshot and a reserved plato, as `viandas:pedir` leaves it. */
  async function viandaAceptada(f: Fixture) {
    return f.t.run(async (ctx) => {
      const customerId = await ctx.db.insert("customers", { nombre: "Ana", consentimiento: { version: "x", fecha: 0 }, actualizadoEn: 0 });
      const menuId = await ctx.db.insert("viandaMenus", { fecha: "2026-11-19" });
      const platoId = await ctx.db.insert("viandaPlatos", { menuId, nombre: "M", precio: 1, cupo: 2, reservados: 1, guarniciones: [], orden: 0 });
      return ctx.db.insert("orders", {
        canal: "vianda",
        estado: "aceptado",
        vianda: {
          token: "t",
          customerId,
          nombre: "Ana",
          telefono: "+541155551234",
          fecha: "2026-11-19",
          franja: { desde: "12:00", hasta: "13:00" },
          platoId,
          plato: "M",
          cantidad: 1,
          precioUnitario: 1,
          pago: "al_retirar",
        },
      });
    });
  }

  it("orders:cancelar, atenderPedido and prepararPedido reject it as CONFLICT, nothing changes", async () => {
    const f = await setup();
    const id = await viandaAceptada(f);
    await expectRejectedUnchanged(f, () => f.as("encargado").mutation(pedidos.cancelar, { orderId: id, motivo: "x" }), "CONFLICT", GESTIONAR);
    await expectRejectedUnchanged(f, () => estado(f, "mozo", id, "entregado"), "CONFLICT", GESTIONAR);
    await expectRejectedUnchanged(f, () => estado(f, "cocina", id, "listo"), "CONFLICT", GESTIONAR);
  });

  it("mesa orders keep cancelling and moving as before (covered by S18 and ordersAnulacion tests)", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await nuevo(f, c);
    await estado(f, "mozo", id, "aceptado");
    await f.as("encargado").mutation(pedidos.cancelar, { orderId: id, motivo: "Se fue" });
    expect((await getOrder(f, id))?.estado).toBe("cancelado");
  });
});
