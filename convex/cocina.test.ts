// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { describe, expect, it } from "vitest";
import { MSG, expectRejectedUnchanged, setup, type Fixture } from "./_test/access.fixture";
import { cartaDePrueba, getOrder, itemsOf, pedidos } from "./_test/orders.helper";
import type { Id } from "./_generated/dataModel";
import { DESHACER_MSG } from "./cocina";

const listos = makeFunctionReference<"query">("cocina:listosParaEntregar");
const cola = makeFunctionReference<"query", Record<string, unknown>, { pedidos: { _id: string; cliente: string | null }[] }>("cocina:cola");
const empezarTodo = makeFunctionReference<"mutation">("cocina:empezarTodo");
const todoListo = makeFunctionReference<"mutation">("cocina:todoListo");
const setSectors = makeFunctionReference<"mutation">("staff:setSectors");

describe("S6: listosParaEntregar", () => {
  it("lists ready mesa orders but never vianda orders", async () => {
    const f = await setup();
    const c = await cartaDePrueba(f);
    const { id } = await f.as("mozo").mutation(pedidos.crear, { canal: "mesa", items: [{ productId: c.agua, opciones: [], cantidad: 1 }] });
    await f.as("mozo").mutation(pedidos.atenderPedido, { orderId: id, estado: "aceptado" });
    await f.as("cocina").mutation(pedidos.prepararPedido, { orderId: id, estado: "en_preparacion" });
    await f.as("cocina").mutation(pedidos.prepararPedido, { orderId: id, estado: "listo" });
    const vianda = await f.t.run(async (ctx) => {
      const customerId = await ctx.db.insert("customers", { nombre: "Ana", consentimiento: { version: "x", fecha: 0 }, actualizadoEn: 0 });
      const menuId = await ctx.db.insert("viandaMenus", { fecha: "2026-11-19" });
      const platoId = await ctx.db.insert("viandaPlatos", { menuId, nombre: "M", precio: 1, cupo: 1, reservados: 1, guarniciones: [], orden: 0 });
      return ctx.db.insert("orders", {
        canal: "vianda",
        estado: "listo",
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
    const ids = (await f.as("mozo").query(listos, {})).map((o: { _id: string }) => o._id);
    expect(ids).toEqual([id]);
    expect(ids).not.toContain(vianda);
  });
});

const estados = async (f: Fixture, id: Id<"orders">) => (await itemsOf(f, id)).map((i) => i.estadoPreparacion);

/** Milanesa (cocina), Flan (barra), Agua (no sector → barra). */
async function mixto(f: Fixture) {
  const c = await cartaDePrueba(f);
  const { id } = await f.as("mozo").mutation(pedidos.crear, {
    canal: "mesa",
    items: [
      { productId: c.milanesa, opciones: [c.jugosa], cantidad: 1 },
      { productId: c.flan, opciones: [], cantidad: 1 },
      { productId: c.agua, opciones: [], cantidad: 1 },
    ],
  });
  return { c, id };
}

describe("S4: an item goes straight to listo", () => {
  it("pendiente → listo without Preparar; the order follows its items", async () => {
    const f = await setup();
    const { id } = await mixto(f);
    const [a, b, c3] = await itemsOf(f, id);
    await f.as("cocina").mutation(pedidos.prepararItem, { itemId: a._id, estado: "listo" });
    expect(await estados(f, id)).toEqual(["listo", "pendiente", "pendiente"]);
    expect((await getOrder(f, id))?.estado).toBe("en_preparacion");
    await f.as("cocina").mutation(pedidos.prepararItem, { itemId: b._id, estado: "listo" });
    await f.as("cocina").mutation(pedidos.prepararItem, { itemId: c3._id, estado: "listo" });
    expect((await getOrder(f, id))?.estado).toBe("listo");
  });

  it("pendiente → entregado is still rejected", async () => {
    const f = await setup();
    const { id } = await mixto(f);
    const [a] = await itemsOf(f, id);
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(pedidos.entregarItem, { itemId: a._id }), "INVALID_TRANSITION");
  });
});

describe("S4: empezarTodo / todoListo", () => {
  it("empezarTodo moves every pending live item to en_preparacion, skipping voided and listo ones", async () => {
    const f = await setup();
    const { id } = await mixto(f);
    const [a, , c3] = await itemsOf(f, id);
    await f.as("cocina").mutation(pedidos.prepararItem, { itemId: a._id, estado: "listo" });
    await f.as("encargado").mutation(pedidos.anularItem, { itemId: c3._id, motivo: "Sin stock" });
    await f.as("cocina").mutation(empezarTodo, { orderId: id });
    expect(await estados(f, id)).toEqual(["listo", "en_preparacion", "pendiente"]);
    expect((await itemsOf(f, id))[2].anulado).toBe(true);
  });

  it("todoListo marks every live item listo (from pendiente or en_preparacion), skips voided; the order becomes listo", async () => {
    const f = await setup();
    const { id } = await mixto(f);
    const [a, , c3] = await itemsOf(f, id);
    await f.as("cocina").mutation(pedidos.prepararItem, { itemId: a._id, estado: "en_preparacion" });
    await f.as("encargado").mutation(pedidos.anularItem, { itemId: c3._id, motivo: "Sin stock" });
    await f.as("cocina").mutation(todoListo, { orderId: id });
    expect(await estados(f, id)).toEqual(["listo", "listo", "pendiente"]);
    expect((await getOrder(f, id))?.estado).toBe("listo");
  });

  it("with a sector only its items move; an assigned member never touches other sectors", async () => {
    const f = await setup();
    const { c, id } = await mixto(f);
    await f.as("cocina").mutation(todoListo, { orderId: id, sectorId: c.sectores.barra });
    expect(await estados(f, id)).toEqual(["pendiente", "listo", "listo"]);

    const g = await setup();
    const m = await mixto(g);
    await g.as("dueno").mutation(setSectors, { membershipId: g.memberships.cocina, sectores: [m.c.sectores.cocina] });
    await expectRejectedUnchanged(g, () => g.as("cocina").mutation(todoListo, { orderId: m.id, sectorId: m.c.sectores.barra }), "FORBIDDEN", "No tenés asignado ese sector.");
    await g.as("cocina").mutation(todoListo, { orderId: m.id });
    expect(await estados(g, m.id)).toEqual(["listo", "pendiente", "pendiente"]);
  });

  it("needs orders.prepare; nothing to move or a cancelled order is INVALID_TRANSITION; nothing changes", async () => {
    const f = await setup();
    const { id } = await mixto(f);
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(todoListo, { orderId: id }), "FORBIDDEN", MSG.noPermission);
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(empezarTodo, { orderId: id }), "FORBIDDEN", MSG.noPermission);
    await f.as("cocina").mutation(todoListo, { orderId: id });
    await expectRejectedUnchanged(f, () => f.as("cocina").mutation(todoListo, { orderId: id }), "INVALID_TRANSITION");

    const g = await setup();
    const m = await mixto(g);
    await g.as("encargado").mutation(pedidos.cancelar, { orderId: m.id, motivo: "Error" });
    await expectRejectedUnchanged(g, () => g.as("cocina").mutation(empezarTodo, { orderId: m.id }), "INVALID_TRANSITION");
  });
});

describe("S5: the queue carries the customer name, never contact data", () => {
  it("take-away orders show the customer's name; mesa orders have none", async () => {
    const f = await setup();
    const { id } = await mixto(f);
    const takeaway = await f.t.run(async (ctx) => {
      const orderId = await ctx.db.insert("orders", {
        canal: "takeaway",
        estado: "aceptado",
        takeAway: { token: "t", nombre: "Lucía", telefono: "+541155551234", retiroEn: 0, loAntesPosible: true, pago: "al_retirar" },
      });
      const [i] = await ctx.db.query("orderItems").withIndex("by_order", (q) => q.eq("orderId", id)).collect();
      const { _id, _creationTime, orderId: _o, ...resto } = i;
      void _id;
      void _creationTime;
      void _o;
      await ctx.db.insert("orderItems", { ...resto, orderId });
      return orderId;
    });
    const { pedidos: ps } = await f.as("cocina").query(cola, {});
    expect(ps.find((p) => p._id === id)?.cliente).toBeNull();
    expect(ps.find((p) => p._id === takeaway)?.cliente).toBe("Lucía");
    expect(JSON.stringify(ps)).not.toContain("+5411");
  });
});

const deshacerListo = makeFunctionReference<"mutation">("cocina:deshacerListo");

describe("Deshacer un Listo marcado por error", () => {
  it("todoListo says what it moved and deshacerListo puts each item back where it was; the order returns to the queue", async () => {
    const f = await setup();
    const { id } = await mixto(f);
    const [a] = await itemsOf(f, id);
    await f.as("cocina").mutation(pedidos.prepararItem, { itemId: a._id, estado: "en_preparacion" });
    const movidos = await f.as("cocina").mutation(todoListo, { orderId: id });
    expect(movidos.map((m: { estado: string }) => m.estado)).toEqual(["en_preparacion", "pendiente", "pendiente"]);
    expect((await f.as("cocina").query(cola, {})).pedidos).toHaveLength(0);
    await f.as("cocina").mutation(deshacerListo, { items: movidos });
    expect(await estados(f, id)).toEqual(["en_preparacion", "pendiente", "pendiente"]);
    expect((await getOrder(f, id))?.estado).toBe("en_preparacion");
    expect((await f.as("cocina").query(cola, {})).pedidos).toHaveLength(1);
  });

  it("is all or nothing: a delivered or voided item can not come back", async () => {
    const f = await setup();
    const { id } = await mixto(f);
    const movidos = await f.as("cocina").mutation(todoListo, { orderId: id });
    await f.as("mozo").mutation(pedidos.entregarItem, { itemId: movidos[0].itemId });
    await expectRejectedUnchanged(f, () => f.as("cocina").mutation(deshacerListo, { items: movidos }), "INVALID_TRANSITION", DESHACER_MSG);
    await f.as("encargado").mutation(pedidos.anularItem, { itemId: movidos[1].itemId, motivo: "Sin stock" });
    await expectRejectedUnchanged(f, () => f.as("cocina").mutation(deshacerListo, { items: [movidos[1]] }), "INVALID_TRANSITION", DESHACER_MSG);
  });

  it("needs orders.prepare and, with assigned sectors, items of those sectors; one order at a time", async () => {
    const f = await setup();
    const { c, id } = await mixto(f);
    const movidos = await f.as("cocina").mutation(todoListo, { orderId: id });
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(deshacerListo, { items: movidos }), "FORBIDDEN", MSG.noPermission);
    await expectRejectedUnchanged(f, () => f.as("cocina").mutation(deshacerListo, { items: [] }), "INVALID_INPUT");
    const otro = await f.as("mozo").mutation(pedidos.crear, { canal: "mesa", items: [{ productId: c.flan, opciones: [], cantidad: 1 }] });
    const suyos = await f.as("cocina").mutation(todoListo, { orderId: otro.id });
    await expectRejectedUnchanged(f, () => f.as("cocina").mutation(deshacerListo, { items: [...movidos, ...suyos] }), "INVALID_INPUT");
    await f.as("dueno").mutation(setSectors, { membershipId: f.memberships.cocina, sectores: [c.sectores.cocina] });
    await expectRejectedUnchanged(f, () => f.as("cocina").mutation(deshacerListo, { items: movidos }), "FORBIDDEN", "No tenés asignado ese sector.");
  });
});

describe("Se terminó: the queue says which product each item is and whether it is sold out", () => {
  it("marking it sold out from the kitchen shows on its items", async () => {
    const f = await setup();
    const { c } = await mixto(f);
    const agotados = async () => {
      const r = (await f.as("cocina").query(cola, {})) as unknown as { pedidos: { items: { productId: string; agotado: boolean }[] }[] };
      return r.pedidos[0].items.map((i) => [i.productId, i.agotado]);
    };
    expect(await agotados()).toEqual([[c.milanesa, false], [c.flan, false], [c.agua, false]]);
    await f.as("cocina").mutation(makeFunctionReference<"mutation">("disponibilidad:marcarAgotado"), { productId: c.flan, hastaNuevoAviso: false });
    expect(await agotados()).toEqual([[c.milanesa, false], [c.flan, true], [c.agua, false]]);
  });
});
