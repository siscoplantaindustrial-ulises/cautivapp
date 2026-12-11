// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "./_generated/dataModel";
import { api as d, clave, cuenta, itemsDe, salon } from "./_test/descuentos.helper";
import { ar } from "./_test/reservas.helper";

/**
 * promo-libre T5 (L9): the libre and the 2x1 (promos-2x1-claro) on the same table. Public API only.
 * (a) a libre never produces a "Promo … −$" bill line; (b) units "por la libre" never count for a 2x1 pair.
 * 2026-11-19 is a Thursday (dia 4).
 */

type Args = Record<string, unknown>;
const api = { ...d, crearPromo: makeFunctionReference<"mutation", Args, { id: Id<"promos"> }>("promos:crear") };

const JUEVES_2100 = ar("2026-11-19T21:00");
const POR_PERSONA = 2500000;
const FLAN = 300000;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(JUEVES_2100);
});
afterEach(() => vi.useRealTimers());

async function escena() {
  vi.setSystemTime(JUEVES_2100);
  return salon();
}
type E = Awaited<ReturnType<typeof escena>>;

const ventana = { vigenciaDesde: "2026-11-01", vigenciaHasta: "2026-11-30", dias: [4], horaDesde: "20:00", horaHasta: "23:00" };
const dosPorUno = async (e: E) =>
  (await e.f.as("dueno").mutation(api.crearPromo, { nombre: "2x1 flan", tipo: "dosPorUno", alcance: "producto", productIds: [e.c.flan], ...ventana })).id;
const libre = async (e: E) =>
  (await e.f.as("dueno").mutation(api.crearPromo, { nombre: "Pizza libre", tipo: "libre", valor: POR_PERSONA, alcance: "producto", productIds: [e.c.flan, e.c.milanesa], ...ventana })).id;

const send = (e: E, items: Args[], libres?: Args[]) =>
  e.f.as("mozo").mutation(api.enviar, { mesaId: e.mesa3, clave: clave(), items, ...(libres === undefined ? {} : { libres }) });
const flanNormal = (e: E, cantidad = 1) => ({ productId: e.c.flan, opciones: [], cantidad });
const flanLibre = (e: E, cantidad = 1) => ({ ...flanNormal(e, cantidad), porLaLibre: true });
const anular = (e: E, itemId: Id<"orderItems">) => e.f.as("encargado").mutation(api.anularItem, { itemId, motivo: "se equivocó" });
const bill = async (e: E) => {
  const b = await cuenta(e.f, e.mesa3);
  return { ...b, promos: (b as { promos?: { nombre: string; tipo: string; descuento: number }[] }).promos };
};

describe("L9 (a): la libre no genera línea de promo en la cuenta", () => {
  it("mesa con un 2x1 y la libre: una sola línea (la del 2x1), por la libre a $0 y los totales cierran", async () => {
    const e = await escena();
    await dosPorUno(e);
    const id = await libre(e);
    await send(e, [], [{ promoId: id, cantidad: 2 }]);
    await send(e, [flanNormal(e, 2)]); // 2x1: la 2.ª sale gratis
    await send(e, [flanLibre(e, 3)]); // por la libre: $0, no es un 2x1
    const b = await bill(e);
    expect(b.promos).toEqual([{ nombre: "2x1 flan", tipo: "dosPorUno", descuento: FLAN }]);
    expect(b).toMatchObject({ consumo: 2 * POR_PERSONA + 2 * FLAN, descuentos: FLAN, saldo: 2 * POR_PERSONA + FLAN });
    expect(b.promos!.reduce((s, p) => s + p.descuento, 0)).toBe(b.descuentos);
    const items = b.items as unknown as { nombre: string; subtotal?: number; promoLibre?: { rol: string } }[];
    expect(items.filter((i) => i.promoLibre?.rol === "porLaLibre").map((i) => i.subtotal)).toEqual([0]);
    expect(items.filter((i) => i.promoLibre?.rol === "cobro").map((i) => i.subtotal)).toEqual([2 * POR_PERSONA]);
  });

  it("solo libre (sin 2x1 ni otras promos): la cuenta no trae líneas de promo", async () => {
    const e = await escena();
    const id = await libre(e);
    await send(e, [flanLibre(e, 2)], [{ promoId: id, cantidad: 1 }]);
    const b = await bill(e);
    expect(b.promos).toBeUndefined();
    expect(b).toMatchObject({ consumo: POR_PERSONA, descuentos: 0, saldo: POR_PERSONA });
  });
});

describe("L9 (b): las unidades por la libre no cuentan para el par del 2x1", () => {
  it("una unidad por la libre no hace gratis la siguiente unidad normal; el par se arma entre las normales", async () => {
    const e = await escena();
    const promo = await dosPorUno(e);
    const id = await libre(e);
    await send(e, [], [{ promoId: id, cantidad: 1 }]);
    await send(e, [flanLibre(e)]);
    const o1 = await send(e, [flanNormal(e)]);
    expect((await itemsDe(e.f, o1.id))[0].promo).toBeUndefined();
    expect((await bill(e)).promos).toBeUndefined();
    const o2 = await send(e, [flanNormal(e)]);
    expect((await itemsDe(e.f, o2.id))[0].promo).toMatchObject({ promoId: promo, descuentoTotal: FLAN });
    expect((await bill(e)).promos).toEqual([{ nombre: "2x1 flan", tipo: "dosPorUno", descuento: FLAN }]);
  });

  it("al anular una unidad normal el recuento no toca las por la libre: siguen a $0 y la línea desaparece", async () => {
    const e = await escena();
    await dosPorUno(e);
    const id = await libre(e);
    await send(e, [], [{ promoId: id, cantidad: 1 }]);
    const l = await send(e, [flanLibre(e, 2)]);
    const o1 = await send(e, [flanNormal(e)]);
    const o2 = await send(e, [flanNormal(e)]);
    expect((await bill(e)).promos).toHaveLength(1);
    await anular(e, (await itemsDe(e.f, o2.id))[0]._id);
    const b = await bill(e);
    expect(b.promos).toBeUndefined();
    expect(b).toMatchObject({ consumo: POR_PERSONA + FLAN, descuentos: 0, saldo: POR_PERSONA + FLAN });
    const [porLaLibre] = await itemsDe(e.f, l.id);
    expect(porLaLibre).toMatchObject({ precioUnitario: 0, libre: { rol: "porLaLibre" } });
    expect(porLaLibre.promo).toBeUndefined();
    expect((await itemsDe(e.f, o1.id))[0].promo).toBeUndefined();
  });
});
