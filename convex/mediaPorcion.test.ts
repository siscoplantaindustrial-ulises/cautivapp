// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { describe, expect, it } from "vitest";
import type { Id } from "./_generated/dataModel";
import { expectRejectedUnchanged, setup } from "./_test/access.fixture";
import { carta } from "./_test/carta.helper";
import { cartaDePrueba, ordersOf } from "./_test/orders.helper";

type Args = Record<string, unknown>;
const mut = <R = unknown>(name: string) => makeFunctionReference<"mutation", Args, R>(name);

const api = {
  crearMesas: mut<{ ids: Id<"tables">[] }>("salon:crearMesas"),
  abrir: mut<{ sessionId: Id<"tableSessions"> }>("mesas:abrir"),
  enviar: mut<{ id: Id<"orders"> }>("comandas:enviar"),
};
const CLAVE = "envio-media-abcdefgh";

async function salon() {
  const f = await setup();
  const c = await cartaDePrueba(f);
  const { ids } = await f.as("dueno").mutation(api.crearMesas, { numeros: [3] });
  await f.as("mozo").mutation(api.abrir, { mesaId: ids[0], comensales: 2 });
  const permitir = () => f.as("dueno").mutation(carta.products.actualizar, { productId: c.milanesa, versionVista: 1, mediaPorcion: true });
  return { f, c, mesa: ids[0], permitir };
}

describe("media porción", () => {
  it("cobra la mitad del precio con sus adicionales y la nombra en el ítem", async () => {
    const { f, c, mesa, permitir } = await salon();
    await permitir();
    const items = [
      { productId: c.milanesa, opciones: [c.jugosa, c.queso], cantidad: 1, media: true },
      { productId: c.milanesa, opciones: [c.jugosa], cantidad: 1 },
    ];
    await f.as("mozo").mutation(api.enviar, { mesaId: mesa, clave: CLAVE, items });
    const { orderItems } = await ordersOf(f);
    expect(orderItems.map((i) => [i.nombre, i.precioUnitario, i.media === true])).toEqual([
      ["Milanesa (media porción)", 450000, true],
      ["Milanesa", 850000, false],
    ]);
  });

  it("no entra en un 2x1, pero sí en una promo por porcentaje", async () => {
    const { f, c, mesa, permitir } = await salon();
    await permitir();
    const promo = (nombre: string, tipo: string, valor?: number) =>
      f.as("dueno").mutation(mut("promos:crear"), {
        nombre, tipo, ...(valor === undefined ? {} : { valor }), alcance: "producto", productIds: [c.milanesa],
        vigenciaDesde: "2020-01-01", vigenciaHasta: "2099-12-31", dias: [0, 1, 2, 3, 4, 5, 6], horaDesde: "00:00", horaHasta: "23:59",
      });
    await promo("2x1", "dosPorUno");
    await promo("10 off", "porcentaje", 10);
    const items = [{ productId: c.milanesa, opciones: [c.jugosa], cantidad: 2, media: true }];
    await f.as("mozo").mutation(api.enviar, { mesaId: mesa, clave: CLAVE, items });
    const [item] = (await ordersOf(f)).orderItems;
    expect(item.promo).toMatchObject({ nombre: "10 off", descuentoTotal: 85000 });
    expect(item.promosDosPorUno).toBeUndefined();
  });

  it("se rechaza en un plato que no la tiene marcada", async () => {
    const { f, c, mesa } = await salon();
    const items = [{ productId: c.milanesa, opciones: [c.jugosa], cantidad: 1, media: true }];
    await expectRejectedUnchanged(
      f,
      () => f.as("mozo").mutation(api.enviar, { mesaId: mesa, clave: CLAVE, items }),
      "CONFLICT",
      '"Milanesa" no se puede pedir en media porción.',
    );
  });
});
