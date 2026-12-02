// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "./_generated/dataModel";
import { MENSAJES_PEDIDO_TAKE_AWAY } from "./_lib/takeawayPedido";
import { expectRejectedUnchanged, setup, type Fixture } from "./_test/access.fixture";
import { cartaDePrueba, ordersOf, pedidos } from "./_test/orders.helper";

type Seguimiento = {
  estado: string;
  retiroEn: number;
  loAntesPosible: boolean;
  motivoCancelacion: string | null;
  pedidosAntes: number;
  total: number;
  items: Array<{ nombre: string; variantes: string[]; cantidad: number; notas: string | null; subtotal: number }>;
} | null;

const takeaway = {
  confirmar: makeFunctionReference<"mutation", Record<string, unknown>, { token: string }>("takeaway:confirmar"),
  seguimiento: makeFunctionReference<"query", { token: string }, Seguimiento>("takeaway:seguimiento"),
  cancelarPorCliente: makeFunctionReference<"mutation", { token: string }, null>("takeaway:cancelarPorCliente"),
  guardarConfiguracion: makeFunctionReference<"mutation">("takeaway:guardarConfiguracion"),
};

/** Wall-clock time in Buenos Aires (UTC-3). 2026-11-19 is a Thursday (dia 4). */
const ar = (fechaHora: string) => Date.parse(`${fechaHora}:00-03:00`);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(ar("2026-11-19T21:02"));
});
afterEach(() => vi.useRealTimers());

async function abierto() {
  const f = await setup();
  const c = await cartaDePrueba(f);
  await f.as("dueno").mutation(takeaway.guardarConfiguracion, {
    horario: [{ dia: 4, desde: "20:00", hasta: "00:30" }],
    preparacionMinutos: 20,
    anticipacionMinutos: 20,
  });
  let n = 0;
  /** A take away order; each one with its own phone so R6 never interferes. */
  const pedir = async (extra: Record<string, unknown> = {}) => {
    n += 1;
    return (
      await f.t.mutation(takeaway.confirmar, {
        items: [
          { productId: c.milanesa, opciones: [c.jugosa, c.queso], cantidad: 2, notas: "sin sal" },
          { productId: c.flan, opciones: [], cantidad: 1 },
        ],
        nombre: "Ana Pérez",
        telefono: `11 1234-56${String(n).padStart(2, "0")}`,
        retiro: { tipo: "lo_antes_posible" },
        ...extra,
      })
    ).token;
  };
  return { f, c, pedir };
}

const seguir = (f: Fixture, token: string) => f.t.query(takeaway.seguimiento, { token });
const idDe = async (f: Fixture, token: string) =>
  (await ordersOf(f)).orders.find((o) => o.takeAway?.token === token)!._id as Id<"orders">;

describe("S6 R4: seguimiento por token", () => {
  it("shows only that order: state, pickup, items and total, without phone, name or token", async () => {
    const { f, pedir } = await abierto();
    const token = await pedir();
    const s = await seguir(f, token);
    expect(s).toEqual({
      estado: "pendiente",
      retiroEn: s!.retiroEn,
      loAntesPosible: true,
      motivoCancelacion: null,
      pago: "al_retirar",
      pagoOnline: null,
      pedidosAntes: 0,
      total: 2 * 900000 + 300000,
      items: [
        { nombre: "Milanesa", variantes: ["Punto: Jugosa", "Extras: Queso"], cantidad: 2, notas: "sin sal", subtotal: 1800000 },
        { nombre: "Flan", variantes: [], cantidad: 1, notas: null, subtotal: 300000 },
      ],
    });
    expect(JSON.stringify(s)).not.toContain("1234");
    expect(JSON.stringify(s)).not.toContain(token);
  });

  it("§11: enlace de otro pedido con token alterado → no encontrado", async () => {
    const { f, pedir } = await abierto();
    const token = await pedir();
    const alterado = `${token.slice(0, -1)}${token.endsWith("0") ? "1" : "0"}`;
    expect(await seguir(f, alterado)).toBeNull();
    expect(await seguir(f, "")).toBeNull();
    expect(await seguir(f, "no-es-un-token")).toBeNull();
  });

  it("S7: the customer sees the bar's acceptance and each later state", async () => {
    const { f, pedir } = await abierto();
    const token = await pedir();
    const id = await idDe(f, token);
    await f.as("mozo").mutation(pedidos.atenderPedido, { orderId: id, estado: "aceptado" });
    expect((await seguir(f, token))?.estado).toBe("aceptado");
    await f.as("cocina").mutation(pedidos.prepararPedido, { orderId: id, estado: "en_preparacion" });
    expect((await seguir(f, token))?.estado).toBe("en_preparacion");
    await f.as("cocina").mutation(pedidos.prepararPedido, { orderId: id, estado: "listo" });
    expect((await seguir(f, token))?.estado).toBe("listo");
  });

  it("S7 S10: a rejection by the bar shows cancelado with its motivo", async () => {
    const { f, pedir } = await abierto();
    const token = await pedir();
    await f.as("encargado").mutation(pedidos.cancelar, { orderId: await idDe(f, token), motivo: "Nos quedamos sin cocina" });
    expect(await seguir(f, token)).toMatchObject({ estado: "cancelado", motivoCancelacion: "Nos quedamos sin cocina", pedidosAntes: 0 });
  });

  it("pedidosAntes counts the take away orders confirmed earlier and still in the queue", async () => {
    const { f, pedir } = await abierto();
    const primero = await pedir();
    const segundo = await pedir();
    const tercero = await pedir();
    expect((await seguir(f, tercero))?.pedidosAntes).toBe(2);
    expect((await seguir(f, segundo))?.pedidosAntes).toBe(1);
    await f.as("mozo").mutation(pedidos.atenderPedido, { orderId: await idDe(f, primero), estado: "aceptado" });
    expect((await seguir(f, tercero))?.pedidosAntes).toBe(2);
    await f.t.mutation(takeaway.cancelarPorCliente, { token: segundo });
    expect((await seguir(f, tercero))?.pedidosAntes).toBe(1);
  });
});

describe("S10: el cliente cancela antes de que el bar acepte", () => {
  it("cancels a pendiente order: cancelado, items voided, frees the phone (R6)", async () => {
    const { f, pedir } = await abierto();
    const token = await pedir();
    expect(await f.t.mutation(takeaway.cancelarPorCliente, { token })).toBeNull();
    expect(await seguir(f, token)).toMatchObject({ estado: "cancelado", motivoCancelacion: MENSAJES_PEDIDO_TAKE_AWAY.canceladoPorCliente });
    const { orders, orderItems } = await ordersOf(f);
    expect(orders[0].estado).toBe("cancelado");
    expect(orderItems.every((i) => i.anulado && i.motivoAnulacion === MENSAJES_PEDIDO_TAKE_AWAY.canceladoPorCliente)).toBe(true);
  });

  it("after the bar accepted → rejected, nothing changes", async () => {
    const { f, pedir } = await abierto();
    const token = await pedir();
    await f.as("mozo").mutation(pedidos.atenderPedido, { orderId: await idDe(f, token), estado: "aceptado" });
    await expectRejectedUnchanged(
      f,
      () => f.t.mutation(takeaway.cancelarPorCliente, { token }),
      "INVALID_TRANSITION",
      MENSAJES_PEDIDO_TAKE_AWAY.noCancelable,
    );
  });

  it("an altered token → not found, nothing changes", async () => {
    const { f, pedir } = await abierto();
    const token = await pedir();
    const alterado = `${token.slice(0, -1)}${token.endsWith("0") ? "1" : "0"}`;
    await expectRejectedUnchanged(f, () => f.t.mutation(takeaway.cancelarPorCliente, { token: alterado }), "NOT_FOUND");
  });
});
