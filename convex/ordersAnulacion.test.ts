// @vitest-environment edge-runtime
import { afterEach, describe, expect, it } from "vitest";
import { MSG, expectRejectedUnchanged, setup, type Fixture } from "./_test/access.fixture";
import { auditRows } from "./_test/carta.helper";
import { cartaDePrueba, getOrder, itemsOf, pedidos, type Carta } from "./_test/orders.helper";
import { setCobrosOverrideForTest } from "./_lib/cobros";
import type { Id } from "./_generated/dataModel";

afterEach(() => setCobrosOverrideForTest({}));

const MOTIVO = "Indicá el motivo.";
const COBRADO = "Registrá la devolución antes de anular un ítem cobrado.";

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

const anular = (f: Fixture, itemId: Id<"orderItems">, motivo: string, who: "encargado" | "mozo" | "cocina" | "dueno" = "encargado") =>
  f.as(who).mutation(pedidos.anularItem, { itemId, motivo });
const cancelar = (f: Fixture, orderId: Id<"orders">, motivo: string, who: "encargado" | "mozo" | "cocina" | "dueno" = "encargado") =>
  f.as(who).mutation(pedidos.cancelar, { orderId, motivo });
const totales = async (f: Fixture, orderId: Id<"orders">) =>
  (await f.as("encargado").query(pedidos.obtener, { orderId })).totales as Record<string, number>;

describe("S5/S13: anular un ítem con motivo y auditoría", () => {
  it("keeps the item, marks it voided with its motivo, drops it from the total and audits it", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await nuevo(f, c);
    const [, flan] = await itemsOf(f, id);
    await anular(f, flan._id, "  Se cayó al piso  ");
    const items = await itemsOf(f, id);
    expect(items).toHaveLength(2);
    expect(items[1]).toMatchObject({ anulado: true, motivoAnulacion: "Se cayó al piso", estadoPreparacion: "pendiente" });
    expect(await totales(f, id)).toMatchObject({ consumo: 1800000, total: 1800000, saldo: 1800000 });
    const rows = await auditRows(f);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      userId: f.users.encargado,
      accion: "orderItems.void",
      entidad: "orderItems",
      entidadId: flan._id,
      antes: { anulado: false, nombre: "Flan", cantidad: 1, precioUnitario: 300000, estadoPreparacion: "pendiente" },
      despues: { anulado: true, nombre: "Flan", cantidad: 1, precioUnitario: 300000, estadoPreparacion: "pendiente" },
      motivo: "Se cayó al piso",
    });
  });

  it("can void an item already delivered; the kitchen sees it voided", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await nuevo(f, c);
    const [mila] = await itemsOf(f, id);
    await f.as("cocina").mutation(pedidos.prepararItem, { itemId: mila._id, estado: "en_preparacion" });
    await f.as("cocina").mutation(pedidos.prepararItem, { itemId: mila._id, estado: "listo" });
    await f.as("mozo").mutation(pedidos.entregarItem, { itemId: mila._id });
    await anular(f, mila._id, "Reclamo del cliente");
    const p = await f.as("cocina").query(pedidos.obtener, { orderId: id });
    expect(p.items[0]).toMatchObject({ anulado: true, motivoAnulacion: "Reclamo del cliente" });
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(pedidos.entregarItem, { itemId: mila._id }), "INVALID_TRANSITION");
  });

  it("motivo is mandatory and up to 500 characters (nothing changes)", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const [item] = await itemsOf(f, await nuevo(f, c));
    await expectRejectedUnchanged(f, () => anular(f, item._id, "   "), "INVALID_INPUT", MOTIVO);
    await expectRejectedUnchanged(f, () => anular(f, item._id, "x".repeat(501)), "INVALID_INPUT", "El motivo no puede superar los 500 caracteres.");
  });

  it("an item already voided cannot be voided again", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const [item] = await itemsOf(f, await nuevo(f, c));
    await anular(f, item._id, "Error de carga");
    await expectRejectedUnchanged(f, () => anular(f, item._id, "Otra vez"), "INVALID_TRANSITION");
  });

  it("S14/S21: anular ítem cobrado sin devolución → rechazado, nothing changes", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await nuevo(f, c);
    const [mila, flan] = await itemsOf(f, id);
    setCobrosOverrideForTest({ itemCobrado: async (_ctx, itemId) => itemId === mila._id });
    await expectRejectedUnchanged(f, () => anular(f, mila._id, "Reclamo"), "CONFLICT", COBRADO);
    await anular(f, flan._id, "Reclamo");
    expect((await itemsOf(f, id))[1].anulado).toBe(true);
  });

  it("without orders.cancel (mozo, cocina) → FORBIDDEN, nothing changes", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const [item] = await itemsOf(f, await nuevo(f, c));
    for (const who of ["mozo", "cocina"] as const) {
      await expectRejectedUnchanged(f, () => anular(f, item._id, "Error", who), "FORBIDDEN", MSG.noPermission);
    }
  });
});

describe("S5/S13/S23: cancelar el pedido con motivo y auditoría, sin cargo", () => {
  it("from pendiente, aceptado or en_preparacion; voids every item, total 0, one audit row", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const pasos: [string, (id: Id<"orders">) => Promise<unknown>][] = [
      ["pendiente", async () => null],
      ["aceptado", (id) => f.as("mozo").mutation(pedidos.atenderPedido, { orderId: id, estado: "aceptado" })],
      [
        "en_preparacion",
        async (id) => {
          await f.as("mozo").mutation(pedidos.atenderPedido, { orderId: id, estado: "aceptado" });
          await f.as("cocina").mutation(pedidos.prepararPedido, { orderId: id, estado: "en_preparacion" });
        },
      ],
    ];
    for (const [desde, llevar] of pasos) {
      const id = await nuevo(f, c);
      await llevar(id);
      expect((await getOrder(f, id))?.estado).toBe(desde);
      const antes = (await auditRows(f)).length;
      await cancelar(f, id, "El cliente se fue");
      expect(await getOrder(f, id)).toMatchObject({ estado: "cancelado", motivoCancelacion: "El cliente se fue" });
      expect((await itemsOf(f, id)).map((i) => [i.anulado, i.motivoAnulacion])).toEqual([
        [true, "El cliente se fue"],
        [true, "El cliente se fue"],
      ]);
      expect(await totales(f, id)).toEqual({ consumo: 0, descuentos: 0, total: 0, cobrado: 0, devuelto: 0, saldo: 0 });
      const rows = (await auditRows(f)).slice(antes);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        userId: f.users.encargado,
        accion: "orders.cancel",
        entidad: "orders",
        entidadId: id,
        antes: { estado: desde },
        despues: { estado: "cancelado" },
        motivo: "El cliente se fue",
      });
    }
  });

  it("an item voided before keeps its own motivo", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await nuevo(f, c);
    const [mila] = await itemsOf(f, id);
    await anular(f, mila._id, "Error de carga");
    await cancelar(f, id, "El cliente se fue");
    expect((await itemsOf(f, id)).map((i) => i.motivoAnulacion)).toEqual(["Error de carga", "El cliente se fue"]);
  });

  it("listo, entregado or cancelado cannot be cancelled (INVALID_TRANSITION, nothing changes)", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await nuevo(f, c);
    await f.as("mozo").mutation(pedidos.atenderPedido, { orderId: id, estado: "aceptado" });
    await f.as("cocina").mutation(pedidos.prepararPedido, { orderId: id, estado: "en_preparacion" });
    await f.as("cocina").mutation(pedidos.prepararPedido, { orderId: id, estado: "listo" });
    await expectRejectedUnchanged(f, () => cancelar(f, id, "Tarde"), "INVALID_TRANSITION");
    await f.as("mozo").mutation(pedidos.atenderPedido, { orderId: id, estado: "entregado" });
    await expectRejectedUnchanged(f, () => cancelar(f, id, "Tarde"), "INVALID_TRANSITION");
    const otro = await nuevo(f, c);
    await cancelar(f, otro, "Error");
    await expectRejectedUnchanged(f, () => cancelar(f, otro, "Otra vez"), "INVALID_TRANSITION");
  });

  it("a cancelled order takes no new items and its items do not move", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await nuevo(f, c);
    await cancelar(f, id, "Error");
    const [mila] = await itemsOf(f, id);
    await expectRejectedUnchanged(
      f,
      () => f.as("mozo").mutation(pedidos.agregarItems, { orderId: id, items: [{ productId: c.agua, opciones: [], cantidad: 1 }] }),
      "CONFLICT",
      "El pedido ya no admite ítems.",
    );
    await expectRejectedUnchanged(
      f,
      () => f.as("cocina").mutation(pedidos.prepararItem, { itemId: mila._id, estado: "en_preparacion" }),
      "INVALID_TRANSITION",
    );
  });

  it("S14: an order with a paid item cannot be cancelled without a refund", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await nuevo(f, c);
    const [, flan] = await itemsOf(f, id);
    setCobrosOverrideForTest({ itemCobrado: async (_ctx, itemId) => itemId === flan._id });
    await expectRejectedUnchanged(f, () => cancelar(f, id, "El cliente se fue"), "CONFLICT", COBRADO);
  });

  it("motivo is mandatory; without orders.cancel → FORBIDDEN (nothing changes)", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const id = await nuevo(f, c);
    await expectRejectedUnchanged(f, () => cancelar(f, id, ""), "INVALID_INPUT", MOTIVO);
    for (const who of ["mozo", "cocina"] as const) {
      await expectRejectedUnchanged(f, () => cancelar(f, id, "Error", who), "FORBIDDEN", MSG.noPermission);
    }
  });
});
