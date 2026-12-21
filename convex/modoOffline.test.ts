// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { describe, expect, it } from "vitest";
import type { Id } from "./_generated/dataModel";
import { MSG, expectRejectedUnchanged, setup } from "./_test/access.fixture";
import { cartaDePrueba, ordersOf } from "./_test/orders.helper";

type Args = Record<string, unknown>;
const mut = <R = unknown>(name: string) => makeFunctionReference<"mutation", Args, R>(name);
const qry = <R = unknown>(name: string) => makeFunctionReference<"query", Args, R>(name);

const api = {
  crearMesas: mut<{ ids: Id<"tables">[] }>("salon:crearMesas"),
  abrir: mut<{ sessionId: Id<"tableSessions"> }>("mesas:abrir"),
  cerrar: mut("mesas:cerrar"),
  enviar: mut<{ id: Id<"orders"> }>("comandas:enviar"),
  variantes: qry<{ productId: string; grupos: { nombre: string; opciones: { nombre: string }[] }[] }[]>("comandas:variantes"),
  cola: qry<{ pedidos: { tomadaEn: number | null }[] }>("cocina:cola"),
};

const APERTURA = "apertura-0001-abcdef";
const ENVIO = "envio-0001-abcdefgh";
const MIN = 60_000;

async function salon() {
  const f = await setup();
  const c = await cartaDePrueba(f);
  const { ids } = await f.as("dueno").mutation(api.crearMesas, { numeros: [3, 5] });
  return { f, c, mesa3: ids[0], mesa5: ids[1], items: [{ productId: c.flan, opciones: [], cantidad: 1 }] };
}

describe("abrir con clave: un reintento no choca con su propia apertura", () => {
  it("returns the same session instead of 'ya está abierta', also once it was closed", async () => {
    const { f, mesa3 } = await salon();
    const args = { mesaId: mesa3, comensales: 2, clave: APERTURA };
    const { sessionId } = await f.as("mozo").mutation(api.abrir, args);
    expect(await f.as("mozo").mutation(api.abrir, args)).toEqual({ sessionId });
    await f.as("dueno").mutation(api.cerrar, { sessionId });
    expect(await f.as("mozo").mutation(api.abrir, args)).toEqual({ sessionId });
    expect(await f.t.run((ctx) => ctx.db.query("tableSessions").collect())).toHaveLength(1);
  });

  it("another opening of an open table is still rejected, and a key belongs to one table", async () => {
    const { f, mesa3, mesa5 } = await salon();
    const mozo = f.as("mozo");
    await mozo.mutation(api.abrir, { mesaId: mesa3, comensales: 2, clave: APERTURA });
    await expectRejectedUnchanged(f, mozo.mutation(api.abrir, { mesaId: mesa3, comensales: 2, clave: "apertura-0002-abcdef" }), "CONFLICT", "La mesa ya está abierta.");
    await expectRejectedUnchanged(f, mozo.mutation(api.abrir, { mesaId: mesa5, comensales: 2, clave: APERTURA }), "CONFLICT", "Esa clave de apertura ya se usó en otra mesa.");
    await expectRejectedUnchanged(f, mozo.mutation(api.abrir, { mesaId: mesa5, comensales: 2, clave: "corta" }), "INVALID_INPUT", "La clave de apertura no es válida.");
  });

  it("the key does not skip the permission", async () => {
    const { f, mesa3 } = await salon();
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2, clave: APERTURA });
    await expectRejectedUnchanged(f, f.as("cocina").mutation(api.abrir, { mesaId: mesa3, comensales: 2, clave: APERTURA }), "FORBIDDEN", MSG.noPermission);
  });
});

describe("enviar con sessionId: una comanda demorada nunca cae en la gente siguiente", () => {
  it("is rejected when the table was closed and opened again, and nothing is stored", async () => {
    const { f, mesa3, items } = await salon();
    const { sessionId } = await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    await f.as("dueno").mutation(api.cerrar, { sessionId });
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 4 });
    await expectRejectedUnchanged(
      f,
      f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave: ENVIO, items, sessionId }),
      "CONFLICT",
      "La mesa se cerró y se volvió a abrir: esta comanda era de la gente anterior.",
    );
  });

  it("goes in with its own session, and a retry after a lost answer returns the same order", async () => {
    const { f, mesa3, items } = await salon();
    const { sessionId } = await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    const args = { mesaId: mesa3, clave: ENVIO, items, sessionId };
    const primero = await f.as("mozo").mutation(api.enviar, { ...args, demoraMs: 5 * MIN });
    expect(await f.as("mozo").mutation(api.enviar, { ...args, demoraMs: 9 * MIN })).toEqual(primero);
    expect((await ordersOf(f)).orders).toHaveLength(1);
  });
});

describe("demoraMs: la cocina sabe que la comanda llegó tarde", () => {
  it.each([
    ["an ordinary send", 2000, false],
    ["ten minutes without connection", 10 * MIN, true],
    ["a wrong clock", 48 * 60 * MIN, false],
    ["a negative time", -5 * MIN, false],
    ["not a number", NaN, false],
  ])("%s", async (_caso, demoraMs, avisa) => {
    const { f, mesa3, items } = await salon();
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa3, comensales: 2 });
    await f.as("mozo").mutation(api.enviar, { mesaId: mesa3, clave: ENVIO, items, demoraMs });
    const [pedido] = (await f.as("dueno").query(api.cola, {})).pedidos;
    if (avisa) expect(Math.abs(Date.now() - demoraMs - pedido.tomadaEn!)).toBeLessThan(5000);
    else expect(pedido.tomadaEn).toBeNull();
  });
});

describe("variantes: todo lo elegible de la carta en una lectura", () => {
  it("lists only the products with groups, with their options", async () => {
    const { f, c } = await salon();
    const v = await f.as("mozo").query(api.variantes, {});
    expect(v.map((p) => p.productId)).toEqual([c.milanesa]);
    expect(v[0].grupos.map((g) => [g.nombre, g.opciones.map((o) => o.nombre)])).toEqual([
      ["Punto", ["Jugosa", "Cocida"]],
      ["Extras", ["Queso", "Huevo"]],
    ]);
  });
  it("is for who loads comandas", async () => {
    const { f } = await salon();
    await expectRejectedUnchanged(f, f.as("cocina").query(api.variantes, {}), "FORBIDDEN", MSG.noPermission);
  });
});
