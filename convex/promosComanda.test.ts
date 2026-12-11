// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "./_generated/dataModel";
import { MSG, expectError } from "./_test/access.fixture";
import { api as d, salon } from "./_test/descuentos.helper";
import { ar } from "./_test/reservas.helper";

/**
 * promos-2x1-claro S4: `promos:dosPorUnoActivos`, the products whose 2x1 would apply to an item loaded right now
 * (what the waiter's comanda shows as a hint). 2026-11-19 is a Thursday (dia 4).
 */

type Args = Record<string, unknown>;
const api = {
  ...d,
  crearPromo: makeFunctionReference<"mutation", Args, { id: Id<"promos"> }>("promos:crear"),
  estadoPromo: makeFunctionReference<"mutation">("promos:cambiarEstado"),
  activos: makeFunctionReference<"query", Args, string[]>("promos:dosPorUnoActivos"),
};

const JUEVES_2100 = ar("2026-11-19T21:00");
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(JUEVES_2100);
});
afterEach(() => vi.useRealTimers());

type E = Awaited<ReturnType<typeof salon>>;
/** A 2x1 on the flan (override anything), Thursdays 20-23 h in November. */
const promo = async (e: E, over: Args = {}) =>
  (
    await e.f.as("dueno").mutation(api.crearPromo, {
      nombre: "2x1 flan",
      tipo: "dosPorUno",
      alcance: "producto",
      productIds: [e.c.flan],
      vigenciaDesde: "2026-11-01",
      vigenciaHasta: "2026-11-30",
      dias: [4],
      horaDesde: "20:00",
      horaHasta: "23:00",
      ...over,
    })
  ).id;
const activos = async (e: E, minuto = Math.floor(Date.now() / 60000)) => (await e.f.as("mozo").query(api.activos, { minuto })).sort();

describe("S4: dosPorUnoActivos", () => {
  it("lista el producto de un 2x1 de producto y no los demás", async () => {
    const e = await salon();
    await promo(e);
    expect(await activos(e)).toEqual([e.c.flan]);
  });

  it("un 2x1 de categoría lista todos los productos de la categoría; uno de cuenta, todos", async () => {
    const e = await salon();
    const id = await promo(e, { alcance: "categoria", productIds: undefined, categoryIds: [e.c.cat] });
    expect(await activos(e)).toEqual([e.c.agua, e.c.flan, e.c.milanesa].sort());
    await e.f.as("dueno").mutation(api.estadoPromo, { promoId: id, estado: "pausada" });
    await promo(e, { alcance: "cuenta", productIds: undefined });
    expect(await activos(e)).toEqual([e.c.agua, e.c.flan, e.c.milanesa].sort());
  });

  it("fuera de su franja horaria, o de su día, no se lista", async () => {
    vi.setSystemTime(ar("2026-11-19T19:00"));
    const e = await salon();
    await promo(e);
    expect(await activos(e)).toEqual([]);
    vi.setSystemTime(ar("2026-11-19T23:01"));
    expect(await activos(e)).toEqual([]);
    vi.setSystemTime(ar("2026-11-18T21:00"));
    expect(await activos(e)).toEqual([]);
    vi.setSystemTime(ar("2026-11-19T23:00"));
    expect(await activos(e)).toEqual([e.c.flan]);
  });

  it("el minuto del cliente no decide: manda la hora del servidor", async () => {
    const e = await salon();
    await promo(e);
    expect(await activos(e, 0)).toEqual([e.c.flan]);
    expect(await activos(e, 99999999)).toEqual([e.c.flan]);
  });

  it("pausada, borrada o con el límite de usos agotado no se lista", async () => {
    const e = await salon();
    const pausada = await promo(e);
    await e.f.as("dueno").mutation(api.estadoPromo, { promoId: pausada, estado: "pausada" });
    expect(await activos(e)).toEqual([]);
    const limite = await promo(e, { limiteUsos: 1 });
    expect(await activos(e)).toEqual([e.c.flan]);
    await e.f.t.run((ctx) => ctx.db.patch(limite, { usosUsados: 1 }));
    expect(await activos(e)).toEqual([]);
  });

  it("con límite de 2 usos y 1 consumido se lista; con los 2 consumidos no", async () => {
    const e = await salon();
    const id = await promo(e, { limiteUsos: 2 });
    await e.f.t.run((ctx) => ctx.db.patch(id, { usosUsados: 1 }));
    expect(await activos(e)).toEqual([e.c.flan]);
    await e.f.t.run((ctx) => ctx.db.patch(id, { usosUsados: 2 }));
    expect(await activos(e)).toEqual([]);
  });

  it("un 2x1 borrado (eliminada) no se lista", async () => {
    const e = await salon();
    const id = await promo(e);
    expect(await activos(e)).toEqual([e.c.flan]);
    await e.f.as("dueno").mutation(makeFunctionReference<"mutation">("promos:eliminar"), { promoId: id });
    expect(await activos(e)).toEqual([]);
  });

  it("las promos de porcentaje y de monto no se listan", async () => {
    const e = await salon();
    await promo(e, { tipo: "porcentaje", valor: 20 });
    await promo(e, { tipo: "monto", valor: 50000 });
    expect(await activos(e)).toEqual([]);
  });

  it("solo con orders.create: cocina y sin sesión se rechazan", async () => {
    const e = await salon();
    await promo(e);
    await expectError(e.f.as("cocina").query(api.activos, { minuto: 0 }), "FORBIDDEN", MSG.noPermission);
    await expectError(e.f.t.query(api.activos, { minuto: 0 }), "UNAUTHENTICATED");
  });
});
