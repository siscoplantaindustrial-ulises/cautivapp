// @vitest-environment edge-runtime
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { agua, api, base, cuenta, descuentosDe, enviar, flan, identidad, itemsDe, milanesa, rechazado, salon } from "./_test/descuentos.helper";

/** reservas T7 (S12): a whole-bill discount leaves out the items already discounted 100 %. */

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const NADA = "No hay nada pendiente de pago para descontar.";

async function mesaCon100() {
  const s = await salon();
  const o1 = await enviar(s.f, s.mesa3, [flan(s.c), agua(s.c)]);
  const o2 = await enviar(s.f, s.mesa3, [milanesa(s.c)]);
  const [flanItem, aguaItem] = await itemsDe(s.f, o1);
  const [milaItem] = await itemsDe(s.f, o2);
  const item100 = (id: typeof milaItem._id) =>
    s.f.as("mozo").mutation(api.aplicar, base(s.mesa3, s.f.users.dueno, { alcance: "item", itemId: id, valor: 100 }));
  return { ...s, o1, o2, flanItem, aguaItem, milaItem, item100 };
}

describe("S12: % de toda la cuenta sin los ítems al 100 %", () => {
  it("10 % es el 10 % de lo que queda (no ~50 %), y el saldo de cada pedido lo refleja", async () => {
    const e = await mesaCon100();
    await e.item100(e.milaItem._id);
    await e.f.as("mozo").mutation(api.aplicar, base(e.mesa3, e.f.users.dueno, { valor: 10 }));
    const b = await cuenta(e.f, e.mesa3);
    expect(b.items.map((i) => i.descuento)).toEqual([30000, 15000, 1800000]);
    expect(b).toMatchObject({ consumo: 2250000, descuentos: 1845000, saldo: 405000 });
    identidad(b);
    const t1 = (await e.f.as("mozo").query(api.obtener, { orderId: e.o1 })).totales;
    const t2 = (await e.f.as("mozo").query(api.obtener, { orderId: e.o2 })).totales;
    expect(t1).toMatchObject({ consumo: 450000, descuentos: 45000, saldo: 405000 });
    expect(t2).toMatchObject({ consumo: 1800000, descuentos: 1800000, saldo: 0 });
    const whole = (await descuentosDe(e.f)).find((d) => d.alcance === "sesion")!;
    expect([...whole.itemsAfectados].sort()).toEqual([e.flanItem._id, e.aguaItem._id].sort());
  });

  it("un monto de toda la cuenta se reparte igual solo entre lo que queda", async () => {
    const e = await mesaCon100();
    await e.item100(e.milaItem._id);
    await e.f.as("mozo").mutation(api.aplicar, base(e.mesa3, e.f.users.dueno, { tipo: "monto", valor: 90000 }));
    const b = await cuenta(e.f, e.mesa3);
    expect(b.items.map((i) => i.descuento)).toEqual([60000, 30000, 1800000]);
    identidad(b);
  });

  it("un ítem bonificado parcialmente sigue en la base original (no se componen)", async () => {
    const e = await mesaCon100();
    await e.f.as("mozo").mutation(api.aplicar, base(e.mesa3, e.f.users.dueno, { alcance: "item", itemId: e.flanItem._id, valor: 50 }));
    await e.f.as("mozo").mutation(api.aplicar, base(e.mesa3, e.f.users.dueno, { valor: 10 }));
    const b = await cuenta(e.f, e.mesa3);
    expect(b.items.map((i) => i.descuento)).toEqual([166072, 16071, 192857]);
    expect(b.descuentos).toBe(375000);
    identidad(b);
  });

  it("con todo bonificado al 100 % no hay base: CONFLICT y nada cambia", async () => {
    const e = await mesaCon100();
    for (const id of [e.flanItem._id, e.aguaItem._id, e.milaItem._id]) await e.item100(id);
    await rechazado(e.f, () => e.f.as("mozo").mutation(api.aplicar, base(e.mesa3, e.f.users.dueno, { valor: 10 })), "CONFLICT", NADA);
    const b = await cuenta(e.f, e.mesa3);
    expect(b).toMatchObject({ consumo: 2250000, descuentos: 2250000, saldo: 0 });
  });
});

describe("S12: al aprobar un % de toda la cuenta pendiente", () => {
  /** The dueño is never limited: his 100 % item discount applies at once. */
  const item100Dueno = (e: Awaited<ReturnType<typeof mesaCon100>>, id: typeof e.milaItem._id) =>
    e.f.as("dueno").mutation(api.aplicar, base(e.mesa3, e.f.users.dueno, { alcance: "item", itemId: id, valor: 100 }));

  /** Mozo limit on (10 % or $1.000): his 10 % of the whole bill (≈ $2.250 → over the monto) goes pending. */
  async function pendiente() {
    const e = await mesaCon100();
    await e.f.as("dueno").mutation(api.guardarLimites, { activo: true, roles: [{ rol: "mozo", porcentajeMax: 10, montoMax: 100000 }] });
    const { id } = await e.f.as("mozo").mutation(api.aplicar, base(e.mesa3, e.f.users.dueno, { valor: 10 }));
    expect((await descuentosDe(e.f)).find((d) => d._id === id)!.estado).toBe("pendiente_aprobacion");
    return { ...e, id };
  }

  it("un ítem bonificado al 100 % entre la carga y la aprobación queda fuera: 10 % de lo que queda", async () => {
    const e = await pendiente();
    await item100Dueno(e, e.milaItem._id);
    // The preview of the approvals screen already leaves the net-0 item out: 10 % of 450000.
    expect((await e.f.as("dueno").query(api.pendientes, {})).find((x) => x._id === e.id)).toMatchObject({ monto: 45000, aprobable: true });
    await e.f.as("dueno").mutation(api.aprobar, { discountId: e.id });
    const b = await cuenta(e.f, e.mesa3);
    expect(b.items.map((i) => i.descuento)).toEqual([30000, 15000, 1800000]);
    expect(b).toMatchObject({ consumo: 2250000, descuentos: 1845000, saldo: 405000 });
    identidad(b);
    const d = (await descuentosDe(e.f)).find((x) => x._id === e.id)!;
    expect(d.estado).toBe("aplicado");
    expect([...d.itemsAfectados].sort()).toEqual([e.flanItem._id, e.aguaItem._id].sort());
  });

  it("si al aprobar todo está al 100 %: CONFLICT y nada cambia", async () => {
    const e = await pendiente();
    for (const id of [e.flanItem._id, e.aguaItem._id, e.milaItem._id]) await item100Dueno(e, id);
    await rechazado(e.f, () => e.f.as("dueno").mutation(api.aprobar, { discountId: e.id }), "CONFLICT", NADA);
    expect((await descuentosDe(e.f)).find((x) => x._id === e.id)!.itemsAfectados).toHaveLength(3);
  });
});
