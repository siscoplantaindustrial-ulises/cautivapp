// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { describe, expect, it } from "vitest";
import type { Id } from "./_generated/dataModel";
import { MSG, expectRejectedUnchanged, setup } from "./_test/access.fixture";
import { cartaDePrueba, itemsOf, ordersOf, pedidos } from "./_test/orders.helper";

type Args = Record<string, unknown>;
const mut = <R = unknown>(name: string) => makeFunctionReference<"mutation", Args, R>(name);
const qry = <R = unknown>(name: string) => makeFunctionReference<"query", Args, R>(name);

type ItemMesa = {
  _id: Id<"orderItems">;
  orderId: Id<"orders">;
  productId: Id<"products"> | null;
  opciones: Id<"modifierOptions">[];
  personaId: Id<"sessionPersons"> | null;
  nombre: string;
  variantes: string[];
  cantidad: number;
  notas: string | null;
  estado: "pendiente" | "en_preparacion" | "listo" | "entregado";
  anulado: boolean;
  motivoAnulacion: string | null;
  pagado: boolean;
};
type VistaMesa = {
  mesa: { _id: Id<"tables">; numero: number; sector: string | null };
  sesion: { _id: Id<"tableSessions">; comensales: number; abiertaEn: number } | null;
  items: ItemMesa[];
};

const api = {
  crearMesas: mut<{ ids: Id<"tables">[] }>("salon:crearMesas"),
  abrir: mut<{ sessionId: Id<"tableSessions"> }>("mesas:abrir"),
  cerrar: mut("mesas:cerrar"),
  enviar: mut<{ id: Id<"orders"> }>("comandas:enviar"),
  mesa: qry<VistaMesa | null>("comandas:mesa"),
  mesas: qry<{ numero: number; sesion: { listos: number } | null }[]>("salon:mesas"),
};

const MSGS = {
  sinSesion: "La mesa no está abierta.",
  clave: "La clave de envío no es válida.",
  claveUsada: "Esa clave de envío ya se usó en otra mesa.",
  sinItems: "El pedido tiene que tener al menos un ítem.",
};

const CLAVE = "envio-0001-abcdefgh";

/** A bar with the test carta and tables 3 and 5; table 3 is open. */
async function salon() {
  const f = await setup();
  const c = await cartaDePrueba(f);
  const { ids } = await f.as("dueno").mutation(api.crearMesas, { numeros: [3, 5] });
  const { sessionId } = await f.as("mozo").mutation(api.abrir, { mesaId: ids[0], comensales: 2 });
  const items = [
    { productId: c.milanesa, opciones: [c.jugosa], cantidad: 2, notas: "sin sal" },
    { productId: c.flan, opciones: [], cantidad: 1 },
  ];
  return { f, c, mesa3: ids[0], mesa5: ids[1], sessionId, items };
}

describe("S7 R1: los ítems se agregan a la sesión abierta; no hay pedidos de mesa sin sesión", () => {
  it("creates a mesa order linked to the open session, with its items", async () => {
    const { f, mesa3, sessionId, items } = await salon();
    const { id } = await f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave: CLAVE, items });
    const { orders, orderItems } = await ordersOf(f);
    expect(orders).toHaveLength(1);
    expect(orders[0]).toMatchObject({
      _id: id,
      canal: "mesa",
      estado: "pendiente",
      sessionId,
      creadoPor: f.users.mozo,
      claveEnvio: CLAVE,
    });
    expect(orderItems.map((i) => [i.nombre, i.cantidad, i.notas ?? null, i.orderId])).toEqual([
      ["Milanesa", 2, "sin sal", id],
      ["Flan", 1, null, id],
    ]);
  });

  it("each send with a new key is a new order of the same session", async () => {
    const { f, mesa3, sessionId, items } = await salon();
    const a = await f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave: CLAVE, items });
    const b = await f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave: "envio-0002-abcdefgh", items: items.slice(1) });
    expect(b.id).not.toBe(a.id);
    const { orders } = await ordersOf(f);
    expect(orders.map((o) => o.sessionId)).toEqual([sessionId, sessionId]);
  });

  it("Cargar en mesa sin sesión → rechazado, and nothing is stored", async () => {
    const { f, mesa5, items } = await salon();
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(api.enviar, { mesaId: mesa5, clave: CLAVE, items }), "CONFLICT", MSGS.sinSesion);
  });

  it("rejects a table whose session was closed", async () => {
    const { f, mesa3, sessionId, items } = await salon();
    await f.as("mozo").mutation(api.cerrar, { sessionId });
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave: CLAVE, items }), "CONFLICT", MSGS.sinSesion);
  });
});

describe("S8 R2: el envío es idempotente", () => {
  it("Doble toque en Enviar → un solo pedido: the same key returns the same order", async () => {
    const { f, mesa3, items } = await salon();
    const a = await f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave: CLAVE, items });
    const before = await f.snapshot();
    const b = await f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave: CLAVE, items });
    expect(b.id).toBe(a.id);
    expect(await f.snapshot()).toEqual(before);
  });

  it("S11: a retry with the same key from another waiter still returns the same order", async () => {
    const { f, mesa3, items } = await salon();
    const a = await f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave: CLAVE, items });
    const b = await f.as("encargado").mutation(api.enviar, { mesaId: mesa3, clave: CLAVE, items });
    expect(b.id).toBe(a.id);
    expect((await ordersOf(f)).orders).toHaveLength(1);
  });

  it("rejects a key already used on another table, and nothing changes", async () => {
    const { f, mesa3, mesa5, items } = await salon();
    await f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave: CLAVE, items });
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa5, comensales: 1 });
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(api.enviar, { mesaId: mesa5, clave: CLAVE, items }), "CONFLICT", MSGS.claveUsada);
  });

  it.each(["", "corta", "con espacios no vale!!", "x".repeat(65)])("rejects the malformed key %j", async (clave) => {
    const { f, mesa3, items } = await salon();
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave, items }), "INVALID_INPUT", MSGS.clave);
  });
});

describe("S10: validaciones de pedidos-core y permisos", () => {
  it("rejects an empty send with the pedidos-core message, and nothing is stored", async () => {
    const { f, mesa3 } = await salon();
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave: CLAVE, items: [] }), "INVALID_INPUT", MSGS.sinItems);
  });

  it("requires orders.create", async () => {
    const { f, mesa3, items } = await salon();
    await expectRejectedUnchanged(f, () => f.as("cocina").mutation(api.enviar, { mesaId: mesa3, clave: CLAVE, items }), "FORBIDDEN", MSG.noPermission);
  });
});

describe("S4: ver ítems de la mesa con su estado de preparación", () => {
  it("lists the open session's items in send order, with variants, notes and state, without amounts", async () => {
    const { f, c, mesa3, sessionId, items } = await salon();
    const a = await f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave: CLAVE, items });
    const b = await f.as("mozo").mutation(api.enviar, {
      mesaId: mesa3,
      clave: "envio-0002-abcdefgh",
      items: [{ productId: c.agua, opciones: [], cantidad: 3 }],
    });
    const [mila] = await itemsOf(f, a.id);
    await f.as("dueno").mutation(pedidos.prepararItem, { itemId: mila._id, estado: "en_preparacion" });
    const vista = (await f.as("mozo").query(api.mesa, { mesaId: mesa3 }))!;
    expect(vista.mesa).toEqual({ _id: mesa3, numero: 3, sector: null });
    expect(vista.sesion).toMatchObject({ _id: sessionId, comensales: 2 });
    expect(vista.items.map((i) => [i.orderId, i.nombre, i.variantes, i.cantidad, i.notas, i.estado, i.anulado])).toEqual([
      [a.id, "Milanesa", ["Jugosa"], 2, "sin sal", "en_preparacion", false],
      [a.id, "Flan", [], 1, null, "pendiente", false],
      [b.id, "Agua", [], 3, null, "pendiente", false],
    ]);
    expect(JSON.stringify(vista)).not.toMatch(/precio|subtotal|total/i);
  });

  it("agilidad: tells product, options and the only person of each item, enough to send it again", async () => {
    const { f, c, mesa3, items } = await salon();
    await f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave: CLAVE, items: [{ ...items[0], persona: { nombre: "Ana" } }, items[1]] });
    const vista = (await f.as("mozo").query(api.mesa, { mesaId: mesa3 }))!;
    expect(vista.items.map((i) => [i.productId, i.opciones])).toEqual([
      [c.milanesa, [c.jugosa]],
      [c.flan, []],
    ]);
    const [mila, flan] = vista.items;
    expect(mila.personaId).not.toBeNull();
    expect(flan.personaId).toBeNull();
    expect(JSON.stringify(vista)).not.toContain("Ana");
    const { id } = await f.as("mozo").mutation(api.enviar, {
      mesaId: mesa3,
      clave: "envio-0002-abcdefgh",
      items: [{ productId: mila.productId, opciones: mila.opciones, cantidad: mila.cantidad, persona: { id: mila.personaId } }],
    });
    expect((await itemsOf(f, id)).map((i) => [i.nombre, i.cantidad, i.personaIds])).toEqual([["Milanesa", 2, [mila.personaId]]]);
  });

  it("agilidad: the ready list says which table each order goes to", async () => {
    const { f, mesa3, items } = await salon();
    const { id } = await f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave: CLAVE, items });
    for (const i of await itemsOf(f, id)) {
      await f.as("dueno").mutation(pedidos.prepararItem, { itemId: i._id, estado: "en_preparacion" });
      await f.as("dueno").mutation(pedidos.prepararItem, { itemId: i._id, estado: "listo" });
    }
    const listos = makeFunctionReference<"query", Args, { _id: Id<"orders">; mesa: number | null; cliente: string | null }[]>("cocina:listosParaEntregar");
    expect((await f.as("mozo").query(listos, {})).map((p) => [p._id, p.mesa, p.cliente])).toEqual([[id, 3, null]]);
  });

  it("shows a voided item with its motivo, and the items of a cancelled order as voided", async () => {
    const { f, mesa3, items } = await salon();
    const a = await f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave: CLAVE, items });
    const [mila] = await itemsOf(f, a.id);
    await f.as("encargado").mutation(pedidos.anularItem, { itemId: mila._id, motivo: "No había más" });
    let vista = (await f.as("mozo").query(api.mesa, { mesaId: mesa3 }))!;
    expect(vista.items.map((i) => [i.nombre, i.anulado, i.motivoAnulacion])).toEqual([
      ["Milanesa", true, "No había más"],
      ["Flan", false, null],
    ]);
    await f.as("encargado").mutation(pedidos.cancelar, { orderId: a.id, motivo: "Se fueron" });
    vista = (await f.as("mozo").query(api.mesa, { mesaId: mesa3 }))!;
    expect(vista.items.map((i) => i.anulado)).toEqual([true, true]);
  });

  it("descuentos-puntuales: `pagado` is true exactly when the item's order has a payment received (same rule as the discount backend)", async () => {
    const { f, c, mesa3, items } = await salon();
    const a = await f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave: CLAVE, items });
    const b = await f.as("mozo").mutation(api.enviar, {
      mesaId: mesa3,
      clave: "envio-0002-abcdefgh",
      items: [{ productId: c.agua, opciones: [], cantidad: 1 }],
    });
    let vista = (await f.as("mozo").query(api.mesa, { mesaId: mesa3 }))!;
    expect(vista.items.map((i) => i.pagado)).toEqual([false, false, false]);
    await f.t.run((ctx) =>
      ctx.db.insert("payments", {
        orderId: a.id,
        monto: 1000,
        moneda: "ARS",
        medio: "efectivo",
        estado: "approved",
        idempotencyKey: "k-pagado-1",
        registradoPor: f.users.mozo,
        creadoEn: 1,
        actualizadoEn: 1,
      }),
    );
    vista = (await f.as("mozo").query(api.mesa, { mesaId: mesa3 }))!;
    expect(vista.items.map((i) => [i.orderId, i.pagado])).toEqual([
      [a.id, true],
      [a.id, true],
      [b.id, false],
    ]);
  });

  it("only shows the current session: a closed session's items are gone, a table without session has none", async () => {
    const { f, mesa3, mesa5, sessionId, items } = await salon();
    await f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave: CLAVE, items });
    await f.as("encargado").mutation(api.cerrar, { sessionId, motivo: "Pagaron en efectivo" });
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 4 });
    const vista = (await f.as("mozo").query(api.mesa, { mesaId: mesa3 }))!;
    expect(vista.sesion).toMatchObject({ comensales: 4 });
    expect(vista.items).toEqual([]);
    expect(await f.as("mozo").query(api.mesa, { mesaId: mesa5 })).toMatchObject({ mesa: { numero: 5 }, sesion: null, items: [] });
  });

  it("the id comes from the URL: a malformed or foreign id reads as null", async () => {
    const { f, sessionId } = await salon();
    expect(await f.as("mozo").query(api.mesa, { mesaId: "no-es-un-id" })).toBeNull();
    expect(await f.as("mozo").query(api.mesa, { mesaId: sessionId })).toBeNull();
  });
});

describe("S6 RF2: Mis mesas muestra el indicador de ítems listos", () => {
  it("counts the live ready items of each open session", async () => {
    const { f, mesa3, items } = await salon();
    const listos = async () => (await f.as("mozo").query(api.mesas, {})).map((m) => [m.numero, m.sesion?.listos ?? null]);
    expect(await listos()).toEqual([[3, 0], [5, null]]);
    const a = await f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave: CLAVE, items });
    const [mila, flan] = await itemsOf(f, a.id);
    for (const it of [mila, flan]) {
      await f.as("dueno").mutation(pedidos.prepararItem, { itemId: it._id, estado: "en_preparacion" });
      await f.as("dueno").mutation(pedidos.prepararItem, { itemId: it._id, estado: "listo" });
    }
    expect(await listos()).toEqual([[3, 2], [5, null]]);
    await f.as("mozo").mutation(pedidos.entregarItem, { itemId: flan._id });
    expect(await listos()).toEqual([[3, 1], [5, null]]);
    await f.as("encargado").mutation(pedidos.anularItem, { itemId: mila._id, motivo: "Se enfrió" });
    expect(await listos()).toEqual([[3, 0], [5, null]]);
  });
});

describe("L5: entregar todos los ítems de un pedido de mesa lo cierra", () => {
  const listos = makeFunctionReference<"query", Args, { _id: Id<"orders"> }[]>("cocina:listosParaEntregar");
  const atender = mut("orders:atenderPedido");
  const estadoDe = (f: Awaited<ReturnType<typeof salon>>["f"], id: Id<"orders">) => f.t.run(async (ctx) => (await ctx.db.get(id))!.estado);

  async function pedidoListo() {
    const s = await salon();
    const { id } = await s.f.as("mozo").mutation(api.enviar, { mesaId: s.mesa3, clave: CLAVE, items: s.items });
    const items = await itemsOf(s.f, id);
    for (const it of items) {
      await s.f.as("dueno").mutation(pedidos.prepararItem, { itemId: it._id, estado: "en_preparacion" });
      await s.f.as("dueno").mutation(pedidos.prepararItem, { itemId: it._id, estado: "listo" });
    }
    return { ...s, id, items };
  }

  it("delivering every item moves the order to entregado and out of Listos para entregar", async () => {
    const { f, id, items } = await pedidoListo();
    await f.as("mozo").mutation(pedidos.entregarItem, { itemId: items[0]._id });
    expect(await estadoDe(f, id)).toBe("listo");
    await f.as("mozo").mutation(pedidos.entregarItem, { itemId: items[1]._id });
    expect(await estadoDe(f, id)).toBe("entregado");
    expect((await f.as("mozo").query(listos, {})).map((o) => o._id)).not.toContain(id);
  });

  it("a delivered order cannot be delivered again, and nothing changes", async () => {
    const { f, id, items } = await pedidoListo();
    for (const it of items) await f.as("mozo").mutation(pedidos.entregarItem, { itemId: it._id });
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(atender, { orderId: id, estado: "entregado" }), "INVALID_TRANSITION");
  });

  it("voiding the last undelivered item also closes the order", async () => {
    const { f, id, items } = await pedidoListo();
    await f.as("mozo").mutation(pedidos.entregarItem, { itemId: items[0]._id });
    await f.as("encargado").mutation(pedidos.anularItem, { itemId: items[1]._id, motivo: "Se cayó" });
    expect(await estadoDe(f, id)).toBe("entregado");
  });

  it("a take-away order is not closed by its items: delivering it also charges it", async () => {
    const { f, c } = await salon();
    const { id } = await f.as("mozo").mutation(pedidos.crear, { canal: "takeaway", items: [{ productId: c.flan, opciones: [], cantidad: 1 }] });
    const [flan] = await itemsOf(f, id);
    await f.as("dueno").mutation(pedidos.prepararItem, { itemId: flan._id, estado: "en_preparacion" });
    await f.as("dueno").mutation(pedidos.prepararItem, { itemId: flan._id, estado: "listo" });
    await f.as("mozo").mutation(pedidos.entregarItem, { itemId: flan._id });
    expect(await estadoDe(f, id)).toBe("listo");
  });
});
