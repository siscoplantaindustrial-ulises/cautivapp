// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "./_generated/dataModel";
import { PEDIDO_MSG } from "./_lib/pedidos";
import { MENSAJES_TAKE_AWAY } from "./_lib/takeaway";
import { MENSAJES_PEDIDO_TAKE_AWAY, normalizarTelefono } from "./_lib/takeawayPedido";
import { expectRejectedUnchanged, setup, type Fixture } from "./_test/access.fixture";
import { carta } from "./_test/carta.helper";
import { cartaDePrueba, getOrder, itemsOf, ordersOf, pedidos } from "./_test/orders.helper";

const takeaway = {
  confirmar: makeFunctionReference<"mutation", Record<string, unknown>, { token: string }>("takeaway:confirmar"),
  guardarConfiguracion: makeFunctionReference<"mutation">("takeaway:guardarConfiguracion"),
  cambiarPausa: makeFunctionReference<"mutation">("takeaway:cambiarPausa"),
};

/** Wall-clock time in Buenos Aires (UTC-3). 2026-11-19 is a Thursday (dia 4). */
const ar = (fechaHora: string) => Date.parse(`${fechaHora}:00-03:00`);
const AHORA = ar("2026-11-19T21:02");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AHORA);
});
afterEach(() => vi.useRealTimers());

/** convex-test keeps Date monotonic (never back, +1 ms per call): set the time before setup. */
async function abierto(ahora = AHORA) {
  vi.setSystemTime(ahora);
  const f = await setup();
  const c = await cartaDePrueba(f);
  await f.as("dueno").mutation(takeaway.guardarConfiguracion, {
    horario: [{ dia: 4, desde: "20:00", hasta: "00:30" }],
    preparacionMinutos: 20,
    anticipacionMinutos: 20,
  });
  return { f, c };
}

const pedido = (c: Awaited<ReturnType<typeof cartaDePrueba>>, extra: Record<string, unknown> = {}) => ({
  items: [
    { productId: c.milanesa, opciones: [c.jugosa, c.queso], cantidad: 2, notas: "sin sal" },
    { productId: c.flan, opciones: [], cantidad: 1 },
  ],
  nombre: "Ana Pérez",
  telefono: "11 1234-5678",
  retiro: { tipo: "lo_antes_posible" },
  ...extra,
});
/** A cart that differs per `n`: the same cart within seconds is a double tap (one order), not a new one. */
const pedidoN = (c: Awaited<ReturnType<typeof cartaDePrueba>>, n: number, extra: Record<string, unknown> = {}) =>
  pedido(c, { items: [{ productId: c.agua, opciones: [], cantidad: 1, notas: `pedido ${n}` }], ...extra });

/** Anonymous caller: take away is public (§7). */
const confirmar = (f: Fixture, args: Record<string, unknown>) => f.t.mutation(takeaway.confirmar, args);

describe("S3: normalizarTelefono (teléfono argentino válido)", () => {
  it("normalizes the usual ways of writing the same number", () => {
    for (const t of ["11 1234-5678", "+54 9 11 1234-5678", "011 15 1234-5678", "(011) 1234 5678", "5491112345678", "1112345678"]) {
      expect(normalizarTelefono(t), t).toBe("+541112345678");
    }
    expect(normalizarTelefono("0351 15 123-4567")).toBe("+543511234567");
    expect(normalizarTelefono("351 1234567")).toBe("+543511234567");
  });

  it("rejects what is not an Argentine number with area code", () => {
    for (const t of ["", "1234", "abc", "011 1234 567", "11 1234 56789", "+1 415 555 1234", "0800 1234 567", "11 1234-5678 ext 2"]) {
      expect(normalizarTelefono(t), t).toBeNull();
    }
  });
});

describe("S1 S3 S4 S5: takeaway:confirmar", () => {
  it("confirms an order without an account: pendiente, pago al retirar, lo antes posible = now + 20 min", async () => {
    const { f, c } = await abierto();
    const { token } = await confirmar(f, pedido(c));
    expect(token).toMatch(/^[0-9a-f]{32}$/);
    const { orders, orderItems } = await ordersOf(f);
    expect(orders).toHaveLength(1);
    expect(orders[0]).toMatchObject({
      canal: "takeaway",
      estado: "pendiente",
      takeAway: { token, nombre: "Ana Pérez", telefono: "+541112345678", loAntesPosible: true, pago: "al_retirar" },
    });
    const demora = orders[0].takeAway!.retiroEn - AHORA;
    expect(demora).toBeGreaterThanOrEqual(20 * 60_000);
    expect(demora).toBeLessThan(20 * 60_000 + 1000);
    expect(orders[0].creadoPor).toBeUndefined();
    expect(orderItems.map((i) => [i.nombre, i.cantidad, i.precioUnitario, i.notas])).toEqual([
      ["Milanesa", 2, 900000, "sin sal"],
      ["Flan", 1, 300000, undefined],
    ]);
  });

  it("R2: the order enters the kitchen queue as soon as it is confirmed", async () => {
    const { f, c } = await abierto();
    await confirmar(f, pedido(c));
    const cola = await f.as("cocina").query(makeFunctionReference<"query">("cocina:cola"), {});
    expect(JSON.stringify(cola)).toContain("Milanesa");
  });

  it("S4: confirms with an offered franja", async () => {
    const { f, c } = await abierto();
    await confirmar(f, pedido(c, { retiro: { tipo: "franja", en: ar("2026-11-19T22:00") } }));
    const { orders } = await ordersOf(f);
    expect(orders[0].takeAway).toMatchObject({ retiroEn: ar("2026-11-19T22:00"), loAntesPosible: false });
  });

  it("each order gets its own random token", async () => {
    const { f, c } = await abierto();
    const a = await confirmar(f, pedido(c));
    const b = await confirmar(f, pedido(c, { telefono: "351 1234567" }));
    expect(a.token).not.toBe(b.token);
  });

  it("trims and collapses the name", async () => {
    const { f, c } = await abierto();
    await confirmar(f, pedido(c, { nombre: "  Ana   Pérez " }));
    expect((await ordersOf(f)).orders[0].takeAway?.nombre).toBe("Ana Pérez");
  });

  it("§11 R1: with take away paused → rejected, nothing stored", async () => {
    const { f, c } = await abierto();
    await f.as("dueno").mutation(takeaway.cambiarPausa, { pausado: true });
    await expectRejectedUnchanged(f, () => confirmar(f, pedido(c)), "CONFLICT", MENSAJES_TAKE_AWAY.pausado);
  });

  it("R1: outside the horario → rejected, nothing stored", async () => {
    const { f, c } = await abierto(ar("2026-11-19T19:00"));
    await expectRejectedUnchanged(f, () => confirmar(f, pedido(c)), "CONFLICT", MENSAJES_TAKE_AWAY.cerrado);
  });

  it("S4: a franja that is not offered → rejected, nothing stored", async () => {
    const { f, c } = await abierto();
    await expectRejectedUnchanged(
      f,
      () => confirmar(f, pedido(c, { retiro: { tipo: "franja", en: ar("2026-11-19T21:15") } })),
      "INVALID_INPUT",
      MENSAJES_TAKE_AWAY.franjaInvalida,
    );
  });

  it("§6: name of 2–60 characters", async () => {
    const { f, c } = await abierto();
    for (const nombre of ["A", "   ", "x".repeat(61)]) {
      await expectRejectedUnchanged(f, () => confirmar(f, pedido(c, { nombre })), "INVALID_INPUT", MENSAJES_PEDIDO_TAKE_AWAY.nombre);
    }
    await confirmar(f, pedido(c, { nombre: "Al" }));
    await confirmar(f, pedido(c, { nombre: "x".repeat(60), telefono: "351 1234567" }));
  });

  it("§6: invalid phone → rejected, nothing stored", async () => {
    const { f, c } = await abierto();
    await expectRejectedUnchanged(f, () => confirmar(f, pedido(c, { telefono: "1234" })), "INVALID_INPUT", MENSAJES_PEDIDO_TAKE_AWAY.telefono);
  });

  it("the phone is optional: without it (or blank) the order is stored with no phone", async () => {
    const { f, c } = await abierto();
    await confirmar(f, pedido(c, { telefono: undefined, redSocial: "@ana.perez" }));
    await confirmar(f, pedidoN(c, 1, { telefono: "   " }));
    const { orders } = await ordersOf(f);
    expect(orders).toHaveLength(2);
    expect(orders[0].takeAway?.telefono).toBeUndefined();
    expect(orders[0].takeAway?.redSocial).toBe("@ana.perez");
    expect(orders[1].takeAway?.telefono).toBeUndefined();
    expect(orders[1].takeAway?.redSocial).toBeUndefined();
  });

  it("the Instagram/Facebook user is optional, trimmed, and rejected when it has spaces or is too long", async () => {
    const { f, c } = await abierto();
    await confirmar(f, pedido(c, { redSocial: "  ana.perez " }));
    expect((await ordersOf(f)).orders[0].takeAway?.redSocial).toBe("ana.perez");
    for (const redSocial of ["ana perez", "x".repeat(101)]) {
      await expectRejectedUnchanged(
        f,
        () => confirmar(f, pedidoN(c, 2, { redSocial })),
        "INVALID_INPUT",
        MENSAJES_PEDIDO_TAKE_AWAY.redSocial,
      );
    }
  });

  it("S13 §9: a sold-out product → rejected naming it, nothing stored", async () => {
    const { f, c } = await abierto();
    await f.as("dueno").mutation(carta.disponibilidad.marcarAgotado, { productId: c.flan, hastaNuevoAviso: true });
    await expectRejectedUnchanged(f, () => confirmar(f, pedido(c)), "CONFLICT", PEDIDO_MSG.agotado("Flan"));
  });

  it("an empty cart → rejected, nothing stored", async () => {
    const { f, c } = await abierto();
    await expectRejectedUnchanged(f, () => confirmar(f, pedido(c, { items: [] })), "INVALID_INPUT", PEDIDO_MSG.sinItems);
  });
});

describe("S12 R6: límite de pedidos sin pagar por teléfono", () => {
  it("§11: third unpaid order with the same phone (in any format) → rejected", async () => {
    const { f, c } = await abierto();
    await confirmar(f, pedidoN(c, 1, { telefono: "11 1234-5678" }));
    await confirmar(f, pedidoN(c, 2, { telefono: "+54 9 11 1234 5678" }));
    await expectRejectedUnchanged(
      f,
      () => confirmar(f, pedidoN(c, 3, { telefono: "011 15 1234-5678" })),
      "CONFLICT",
      MENSAJES_PEDIDO_TAKE_AWAY.limite,
    );
    await confirmar(f, pedidoN(c, 4, { telefono: "351 1234567" }));
  });

  it("S14: open orders paid online do not count; the exact message and nothing stored for orders waiting for their payment", async () => {
    const { f, c } = await abierto();
    await confirmar(f, pedidoN(c, 5));
    await confirmar(f, pedidoN(c, 6));
    const ids = (await ordersOf(f)).orders.map((o) => o._id as Id<"orders">);
    const marcar = (id: Id<"orders">, extra: Record<string, unknown>) =>
      f.t.run(async (ctx) => ctx.db.patch(id, { takeAway: { ...(await ctx.db.get(id))!.takeAway!, pago: "online", ...extra } }));
    // Waiting for their online payment: still counted.
    for (const id of ids) await marcar(id, {});
    await expectRejectedUnchanged(f, () => confirmar(f, pedidoN(c, 7)), "CONFLICT", MENSAJES_PEDIDO_TAKE_AWAY.limite);
    expect(MENSAJES_PEDIDO_TAKE_AWAY.limite).toBe(
      "Ya hay 2 pedidos sin pagar abiertos con este teléfono. Retiralos o esperá a que se cierren para pedir otro.",
    );
    // Paid online: no longer counted.
    for (const id of ids) await marcar(id, { pagoAprobadoEn: AHORA });
    await confirmar(f, pedidoN(c, 8));
    await confirmar(f, pedidoN(c, 9));
    expect((await ordersOf(f)).orders).toHaveLength(4);
    await expectRejectedUnchanged(f, () => confirmar(f, pedidoN(c, 10)), "CONFLICT", MENSAJES_PEDIDO_TAKE_AWAY.limite);
  });

  it("a delivered or cancelled order no longer counts", async () => {
    const { f, c } = await abierto();
    await confirmar(f, pedidoN(c, 11));
    await confirmar(f, pedidoN(c, 12));
    const [primero, segundo] = (await ordersOf(f)).orders.map((o) => o._id as Id<"orders">);
    await f.as("dueno").mutation(pedidos.cancelar, { orderId: primero, motivo: "Rechazado por el bar" });
    await confirmar(f, pedidoN(c, 13));
    await f.t.run((ctx) => ctx.db.patch(segundo, { estado: "entregado" }));
    await confirmar(f, pedidoN(c, 14));
    expect((await getOrder(f, primero))?.estado).toBe("cancelado");
    expect(await itemsOf(f, segundo)).toHaveLength(1);
  });
});

describe("pedidos-core: staff orders keep their author", () => {
  it("orders:crear still records creadoPor", async () => {
    const { f, c } = await abierto();
    const { id } = await f.as("mozo").mutation(pedidos.crear, { canal: "mesa", items: [{ productId: c.agua, opciones: [], cantidad: 1 }] });
    expect((await getOrder(f, id))?.creadoPor).toBe(f.users.mozo);
    expect((await getOrder(f, id))?.takeAway).toBeUndefined();
  });
});
