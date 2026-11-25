// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { describe, expect, it } from "vitest";
import type { Id } from "./_generated/dataModel";
import { MSG, expectRejectedUnchanged, setup } from "./_test/access.fixture";
import { cartaDePrueba, ordersOf } from "./_test/orders.helper";

type Args = Record<string, unknown>;
const mut = <R = unknown>(name: string) => makeFunctionReference<"mutation", Args, R>(name);

const api = {
  crearMesas: mut<{ ids: Id<"tables">[] }>("salon:crearMesas"),
  abrir: mut<{ sessionId: Id<"tableSessions"> }>("mesas:abrir"),
  cerrar: mut("mesas:cerrar"),
  enviar: mut<{ id: Id<"orders"> }>("comandas:enviar"),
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
