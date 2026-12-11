// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Doc, Id } from "./_generated/dataModel";
import { PRIVACY_POLICY_VERSION } from "./_lib/privacy";
import type { Fixture } from "./_test/access.fixture";
import { agua, api as d, base, clave, cuenta, enviar, flan, itemsDe, salon } from "./_test/descuentos.helper";
import { RESERVA, ar, configurar, panel } from "./_test/reservas.helper";

/**
 * promos T2 (S2-S10, ADR-013): the engine applied when an item is loaded at a table. Every call goes through the
 * public API. Dates: 2026-11-17 is a Tuesday (dia 2) and 2026-11-19 a Thursday (dia 4).
 */

type Args = Record<string, unknown>;
const mut = <R = unknown>(name: string) => makeFunctionReference<"mutation", Args, R>(name);
const qry = <R = unknown>(name: string) => makeFunctionReference<"query", Args, R>(name);

const api = {
  ...d,
  crearPromo: mut<{ id: Id<"promos"> }>("promos:crear"),
  estadoPromo: mut("promos:cambiarEstado"),
  agregarItems: mut("orders:agregarItems"),
  obtenerPedido: qry<{ totales: { consumo: number; descuentos: number; total: number }; items: Record<string, unknown>[] }>("orders:obtener"),
  cobrarManual: mut<{ monto: number }>("pagosMesa:cobrarManual"),
  cotizar: qry<{ monto: number }>("pagosMesa:cotizar"),
  solicitar: mut<{ ok: true; token: string }>("mesas:solicitar"),
  aceptar: mut("mesas:aceptar"),
  anfitrion: mut<{ ids: Id<"discounts">[] }>("descuentos:aplicarAnfitrion"),
  asociar: mut("reservasMesa:asociar"),
  confirmarTakeaway: mut<{ token: string }>("takeaway:confirmar"),
  guardarTakeaway: mut("takeaway:guardarConfiguracion"),
  agregarPlato: mut<Id<"viandaPlatos">>("viandasMenu:agregarPlato"),
  pedirVianda: mut<{ token: string }>("viandas:pedir"),
  ensureUser: mut("users:ensureUser"),
  register: mut("customers:register"),
};

type ItemBill = { anulado: boolean; subtotal?: number; descuento?: number; promo?: { nombre: string; tipo: string; valor: number; descuento: number } };

const JUEVES_2100 = ar("2026-11-19T21:00");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(JUEVES_2100);
});
afterEach(() => vi.useRealTimers());

/** convex-test keeps Date monotonic: set the time before `setup`. */
async function escena(ahora = JUEVES_2100) {
  vi.setSystemTime(ahora);
  return salon();
}
type E = Awaited<ReturnType<typeof escena>>;

/** An active promo: Thursdays 20-23 h in November, 20 % off the flan (override anything). */
async function promo(e: E, over: Args = {}) {
  const { id } = await e.f.as("dueno").mutation(api.crearPromo, {
    nombre: "Promo de flan",
    tipo: "porcentaje",
    valor: 20,
    alcance: "producto",
    productIds: [e.c.flan],
    vigenciaDesde: "2026-11-01",
    vigenciaHasta: "2026-11-30",
    dias: [4],
    horaDesde: "20:00",
    horaHasta: "23:00",
    ...over,
  });
  // L10: `crear` already leaves it active.
  return id;
}
const promoDe = (f: Fixture, id: Id<"promos">) => f.t.run((ctx) => ctx.db.get(id)) as Promise<Doc<"promos">>;
const usos = async (f: Fixture, id: Id<"promos">) => (await promoDe(f, id)).usosUsados;
const itemsOrden = async (f: Fixture, orderId: Id<"orders">) => itemsDe(f, orderId);
const bill = async (e: E, mesaId = e.mesa3) => {
  const b = await cuenta(e.f, mesaId);
  return { ...b, items: b.items as ItemBill[], promos: (b as { promos?: { nombre: string; tipo: string; descuento: number }[] }).promos };
};
const anular = (e: E, itemId: Id<"orderItems">) => e.f.as("encargado").mutation(api.anularItem, { itemId, motivo: "se equivocó" });
const flanX = (e: E, cantidad = 1) => flan(e.c, cantidad);

describe("S2 S5 R3: la franja del bar al cargar el ítem (comanda del mozo)", () => {
  it("martes de 20 a 23 h: a las 22:59 aplica y a las 23:01 no", async () => {
    const e = await escena(ar("2026-11-17T22:59"));
    const id = await promo(e, { dias: [2] });
    const o1 = await enviar(e.f, e.mesa3, [flanX(e)]);
    const [i1] = await itemsOrden(e.f, o1);
    expect(i1.promo).toMatchObject({ promoId: id, nombre: "Promo de flan", tipo: "porcentaje", valor: 20, descuentoPorUnidad: [60000], descuentoTotal: 60000, unidadesBonificadas: 1 });
    expect(await usos(e.f, id)).toBe(1);
    vi.setSystemTime(ar("2026-11-17T23:01"));
    const o2 = await enviar(e.f, e.mesa3, [flanX(e)]);
    const [i2] = await itemsOrden(e.f, o2);
    expect(i2.promo).toBeUndefined();
    expect(await usos(e.f, id)).toBe(1);
    const b = await bill(e);
    expect(b).toMatchObject({ consumo: 600000, descuentos: 60000, saldo: 540000 });
    expect(b.items.map((i) => i.descuento)).toEqual([60000, 0]);
  });

  it("otro día, fuera de la vigencia, o un producto que la promo no cubre: sin promo", async () => {
    const e = await escena(ar("2026-11-18T21:00"));
    await promo(e);
    await promo(e, { dias: [3], vigenciaDesde: "2026-12-01", vigenciaHasta: "2026-12-31", nombre: "Diciembre" });
    const o = await enviar(e.f, e.mesa3, [flanX(e), agua(e.c)]);
    for (const i of await itemsOrden(e.f, o)) expect(i.promo).toBeUndefined();
    vi.setSystemTime(JUEVES_2100);
    const o2 = await enviar(e.f, e.mesa3, [agua(e.c)]);
    expect((await itemsOrden(e.f, o2))[0].promo).toBeUndefined();
  });

  it("ítems sin promo: la cuenta no cambia (sin campo promo ni descuento)", async () => {
    const e = await escena();
    await enviar(e.f, e.mesa3, [flanX(e), agua(e.c)]);
    const b = await bill(e);
    expect(b).toMatchObject({ consumo: 450000, descuentos: 0, saldo: 450000 });
    expect(b.items.map((i) => Object.keys(i).sort())).toEqual([
      ["anulado", "cantidad", "descuento", "enProceso", "falta", "itemId", "libre", "nombre", "opciones", "pagado", "precioUnitario", "subtotal"],
      ["anulado", "cantidad", "descuento", "enProceso", "falta", "itemId", "libre", "nombre", "opciones", "pagado", "precioUnitario", "subtotal"],
    ]);
  });
});

describe("S5: agregar ítems a un pedido de mesa también evalúa promos", () => {
  it("orders:agregarItems aplica la promo y suma el uso", async () => {
    const e = await escena();
    const id = await promo(e);
    const o = await enviar(e.f, e.mesa3, [agua(e.c)]);
    await e.f.as("mozo").mutation(api.agregarItems, { orderId: o, items: [flanX(e)] });
    const items = await itemsOrden(e.f, o);
    expect(items.find((i) => i.nombre === "Flan")!.promo).toMatchObject({ promoId: id, descuentoTotal: 60000 });
    expect(await usos(e.f, id)).toBe(1);
  });
});

describe("S3: dos promos, gana la de mayor beneficio", () => {
  it("20 % ($ 600) contra $ 1.000 de monto: gana el monto y solo cuenta un uso en esa promo", async () => {
    const e = await escena();
    const porcentaje = await promo(e);
    const monto = await promo(e, { nombre: "Mil menos", tipo: "monto", valor: 100000 });
    const o = await enviar(e.f, e.mesa3, [flanX(e)]);
    const [i] = await itemsOrden(e.f, o);
    expect(i.promo).toMatchObject({ promoId: monto, nombre: "Mil menos", tipo: "monto", valor: 100000, descuentoTotal: 100000 });
    expect(await usos(e.f, monto)).toBe(1);
    expect(await usos(e.f, porcentaje)).toBe(0);
    expect(await bill(e)).toMatchObject({ consumo: 300000, descuentos: 100000, saldo: 200000 });
  });
});

describe("S6: 2x1 por unidades del mismo producto en la sesión", () => {
  it("dos pedidos distintos forman el par; anular una unidad recalcula el par y el uso", async () => {
    const e = await escena();
    const id = await promo(e, { tipo: "dosPorUno", valor: 0 });
    const o1 = await enviar(e.f, e.mesa3, [flanX(e)]);
    expect((await itemsOrden(e.f, o1))[0].promo).toBeUndefined();
    expect(await bill(e)).toMatchObject({ consumo: 300000, descuentos: 0 });
    const o2 = await enviar(e.f, e.mesa3, [flanX(e)]);
    const [i2] = await itemsOrden(e.f, o2);
    expect(i2.promo).toMatchObject({ promoId: id, tipo: "dosPorUno", descuentoPorUnidad: [300000], unidadesBonificadas: 1 });
    expect(await usos(e.f, id)).toBe(1);
    expect(await bill(e)).toMatchObject({ consumo: 600000, descuentos: 300000, saldo: 300000 });
    const o3 = await enviar(e.f, e.mesa3, [flanX(e)]);
    expect((await itemsOrden(e.f, o3))[0].promo).toBeUndefined();
    expect(await bill(e)).toMatchObject({ consumo: 900000, descuentos: 300000, saldo: 600000 });

    // The second unit is voided: the free unit disappears with it and the third one becomes the pair of the first.
    await anular(e, i2._id);
    expect(await usos(e.f, id)).toBe(1);
    const [i3] = await itemsOrden(e.f, o3);
    expect(i3.promo).toMatchObject({ promoId: id, descuentoPorUnidad: [300000] });
    expect((await itemsOrden(e.f, o1))[0].promo).toBeUndefined();
    expect(await bill(e)).toMatchObject({ consumo: 600000, descuentos: 300000, saldo: 300000 });

    // The first unit is voided: the pair is gone and the use is given back.
    await anular(e, (await itemsOrden(e.f, o1))[0]._id);
    expect(await usos(e.f, id)).toBe(0);
    expect((await itemsOrden(e.f, o3))[0].promo).toBeUndefined();
    expect(await bill(e)).toMatchObject({ consumo: 300000, descuentos: 0, saldo: 300000 });
  });

  it("en un mismo pedido de 3 unidades solo la segunda es gratis", async () => {
    const e = await escena();
    const id = await promo(e, { tipo: "dosPorUno", valor: 0 });
    const o = await enviar(e.f, e.mesa3, [flanX(e, 3)]);
    expect((await itemsOrden(e.f, o))[0].promo).toMatchObject({ descuentoPorUnidad: [0, 300000, 0], unidadesBonificadas: 1 });
    expect(await usos(e.f, id)).toBe(1);
    expect(await bill(e)).toMatchObject({ consumo: 900000, descuentos: 300000 });
  });

  it("cancelar el pedido con la unidad gratis la devuelve y recalcula", async () => {
    const e = await escena();
    const id = await promo(e, { tipo: "dosPorUno", valor: 0 });
    await enviar(e.f, e.mesa3, [flanX(e)]);
    const o2 = await enviar(e.f, e.mesa3, [flanX(e)]);
    expect(await usos(e.f, id)).toBe(1);
    await e.f.as("encargado").mutation(mut("orders:cancelar"), { orderId: o2, motivo: "error" });
    expect(await usos(e.f, id)).toBe(0);
    expect(await bill(e)).toMatchObject({ consumo: 300000, descuentos: 0 });
  });
});

describe("S8: tope de usos en toda la vigencia", () => {
  it("con tope 2 entre dos sesiones: la unidad que pasa el tope paga entera y los usos paran en 2", async () => {
    const e = await escena();
    const id = await promo(e, { limiteUsos: 2 });
    await enviar(e.f, e.mesa3, [flanX(e)]);
    expect(await usos(e.f, id)).toBe(1);
    const { sessionId } = await e.f.as("mozo").mutation(api.abrir, { mesaId: e.mesa5, comensales: 2 });
    expect(sessionId).toBeDefined();
    const o = await enviar(e.f, e.mesa5, [flanX(e, 2)]);
    const [i] = await itemsOrden(e.f, o);
    expect(i.promo).toMatchObject({ descuentoPorUnidad: [60000, 0], unidadesBonificadas: 1, descuentoTotal: 60000 });
    expect(await usos(e.f, id)).toBe(2);
    expect(await bill(e, e.mesa5)).toMatchObject({ consumo: 600000, descuentos: 60000, saldo: 540000 });
    // Reached: the next one pays full price and the counter does not move.
    const o4 = await enviar(e.f, e.mesa5, [flanX(e)]);
    expect((await itemsOrden(e.f, o4))[0].promo).toBeUndefined();
    expect(await usos(e.f, id)).toBe(2);
    expect(await bill(e, e.mesa5)).toMatchObject({ consumo: 900000, descuentos: 60000 });
  });

  it("anular un ítem con promo devuelve su uso", async () => {
    const e = await escena();
    const id = await promo(e, { limiteUsos: 1 });
    const o = await enviar(e.f, e.mesa3, [flanX(e)]);
    await anular(e, (await itemsOrden(e.f, o))[0]._id);
    expect(await usos(e.f, id)).toBe(0);
    const o2 = await enviar(e.f, e.mesa3, [flanX(e)]);
    expect((await itemsOrden(e.f, o2))[0].promo).toMatchObject({ promoId: id });
    expect(await usos(e.f, id)).toBe(1);
  });
});

describe("S7: alcance cuenta", () => {
  it("se aplica a cada ítem cargado dentro de la franja", async () => {
    const e = await escena();
    const id = await promo(e, { alcance: "cuenta", productIds: undefined, valor: 10 });
    await enviar(e.f, e.mesa3, [flanX(e), agua(e.c)]);
    const b = await bill(e);
    expect(b).toMatchObject({ consumo: 450000, descuentos: 45000, saldo: 405000 });
    expect(b.items.map((i) => i.promo?.descuento)).toEqual([30000, 15000]);
    expect(await usos(e.f, id)).toBe(2);
  });
});

describe("S5: take-away y viandas nunca reciben promos", () => {
  it("take-away: el ítem se guarda sin promo y el uso no se mueve", async () => {
    const e = await escena();
    const id = await promo(e, { alcance: "cuenta", productIds: undefined });
    await e.f.as("dueno").mutation(api.guardarTakeaway, { horario: [{ dia: 4, desde: "20:00", hasta: "23:30" }], preparacionMinutos: 20, anticipacionMinutos: 20 });
    await e.f.t.mutation(api.confirmarTakeaway, {
      items: [{ productId: e.c.flan, opciones: [], cantidad: 2 }],
      nombre: "Ana Pérez",
      telefono: "11 1234-5678",
      retiro: { tipo: "lo_antes_posible" },
    });
    const items = await e.f.t.run((ctx) => ctx.db.query("orderItems").collect());
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ precioUnitario: 300000, cantidad: 2 });
    expect(items[0].promo).toBeUndefined();
    expect(await usos(e.f, id)).toBe(0);
  });

  it("vianda: el precio del plato queda entero y el uso no se mueve", async () => {
    const e = await escena();
    const id = await promo(e, { alcance: "cuenta", productIds: undefined });
    const platoId = await e.f.as("dueno").mutation(api.agregarPlato, { fecha: "2026-11-20", nombre: "Milanesa", precio: 850000, cupo: 8, guarniciones: [] });
    const ana = e.f.asIdentity("ana", { email: "ana@cliente.com", emailVerified: true, name: "ana" });
    await ana.mutation(api.ensureUser, {});
    await ana.mutation(api.register, { nombre: "Ana Pérez", politicaVersion: PRIVACY_POLICY_VERSION, telefono: "+54 11 5555-1234" });
    await ana.mutation(api.pedirVianda, { platoId, cantidad: 2 });
    const [orden] = await e.f.t.run((ctx) => ctx.db.query("orders").collect());
    expect(orden.vianda).toMatchObject({ cantidad: 2, precioUnitario: 850000 });
    expect(await e.f.t.run((ctx) => ctx.db.query("orderItems").collect())).toEqual([]);
    expect(await usos(e.f, id)).toBe(0);
  });
});

describe("S9 R4: una promo vencida, pausada o cambiada no altera lo ya cargado", () => {
  it("el ítem conserva su precio con la promo pausada, vencida o con otro valor", async () => {
    const e = await escena();
    const id = await promo(e);
    const o = await enviar(e.f, e.mesa3, [flanX(e)]);
    const antes = await bill(e);
    expect(antes).toMatchObject({ consumo: 300000, descuentos: 60000 });
    await e.f.as("dueno").mutation(api.estadoPromo, { promoId: id, estado: "pausada" });
    expect(await bill(e)).toEqual(antes);
    await e.f.t.run((ctx) => ctx.db.patch(id, { estado: "vencida", valor: 90, nombre: "Otro nombre", vigenciaHasta: "2026-11-01" }));
    expect(await bill(e)).toEqual(antes);
    expect((await itemsOrden(e.f, o))[0].promo).toMatchObject({ nombre: "Promo de flan", valor: 20, descuentoTotal: 60000 });
    // And a new load no longer gets it.
    const o2 = await enviar(e.f, e.mesa3, [flanX(e)]);
    expect((await itemsOrden(e.f, o2))[0].promo).toBeUndefined();
  });
});

describe("S10 L3f: el anfitrión quita la promo y devuelve el uso", () => {
  it("el ítem bonificado queda a 100 % sobre su precio de lista, sin promo, y el uso vuelve", async () => {
    const e = await escena();
    vi.setSystemTime(JUEVES_2100);
    await configurar(e.f);
    const id = await promo(e, { limiteUsos: 5 });
    const { id: reservationId } = await e.f.as("encargado").mutation(panel.crear, { ...RESERVA, hora: "21:30", personas: 6 });
    await e.f.as("mozo").mutation(api.asociar, { sessionId: e.sessionId, reservationId });
    const o = await enviar(e.f, e.mesa3, [flanX(e), agua(e.c)]);
    expect(await usos(e.f, id)).toBe(1);
    const [flanItem] = await itemsOrden(e.f, o);
    expect(await bill(e)).toMatchObject({ consumo: 450000, descuentos: 60000 });
    await e.f.as("mozo").mutation(api.anfitrion, { mesaId: e.mesa3, clave: clave(), presentes: 6, itemIds: [flanItem._id] });
    const [despues] = await itemsOrden(e.f, o);
    expect(despues.promo).toBeUndefined();
    expect(await usos(e.f, id)).toBe(0);
    expect(await bill(e)).toMatchObject({ consumo: 450000, descuentos: 300000, saldo: 150000 });
  });
});

describe("S4: el descuento del personal va sobre el precio con promo", () => {
  it("10 % sobre un flan con 20 % de promo: 3.000 → 2.400 → 2.160", async () => {
    const e = await escena();
    await promo(e);
    const o = await enviar(e.f, e.mesa3, [flanX(e)]);
    const [item] = await itemsOrden(e.f, o);
    await e.f.as("mozo").mutation(api.aplicar, base(e.mesa3, e.f.users.dueno, { alcance: "item", itemId: item._id, valor: 10 }));
    const b = await bill(e);
    expect(b).toMatchObject({ consumo: 300000, descuentos: 84000, saldo: 216000 });
    expect(b.items[0]).toMatchObject({ descuento: 84000, promo: { descuento: 60000 } });
  });

  it("10 % de toda la cuenta se calcula sobre lo que queda con promo", async () => {
    const e = await escena();
    await promo(e);
    await enviar(e.f, e.mesa3, [flanX(e), agua(e.c)]);
    await e.f.as("mozo").mutation(api.aplicar, base(e.mesa3, e.f.users.dueno, { alcance: "sesion", valor: 10 }));
    // base 2.400 + 1.500 = 3.900 → 10 % = 390
    const b = await bill(e);
    expect(b).toMatchObject({ consumo: 450000, descuentos: 99000, saldo: 351000 });
    expect(b.items.map((i) => i.descuento)).toEqual([84000, 15000]);
  });
});

describe("S4: el total es el mismo en la cuenta, el pedido y los cobros", () => {
  async function conPromos() {
    const e = await escena();
    await promo(e);
    const o = await enviar(e.f, e.mesa3, [flanX(e), agua(e.c)]);
    return { e, o };
  }

  it("cuenta, orders:obtener y pago por ítems suman lo mismo", async () => {
    const { e, o } = await conPromos();
    const b = await bill(e);
    expect(b).toMatchObject({ consumo: 450000, descuentos: 60000, saldo: 390000 });
    const pedido = await e.f.as("mozo").query(api.obtenerPedido, { orderId: o });
    expect(pedido.totales).toMatchObject({ consumo: 450000, descuentos: 60000, total: 390000 });
    const [flanItem, aguaItem] = await itemsOrden(e.f, o);
    const sel = (itemId: Id<"orderItems">) => [{ itemId, numerador: 1, denominador: 1 }];
    const cobro = (itemId: Id<"orderItems">) => e.f.as("mozo").mutation(api.cobrarManual, { mesaId: e.mesa3, medio: "efectivo", clave: clave(), forma: "items", seleccion: sel(itemId) });
    expect((await cobro(flanItem._id)).monto).toBe(240000);
    expect((await cobro(aguaItem._id)).monto).toBe(150000);
    expect(await bill(e)).toMatchObject({ consumo: 450000, descuentos: 60000, pagado: 390000, saldo: 0 });
  });

  it("cobrar toda la mesa cobra el mismo total de la cuenta", async () => {
    const { e } = await conPromos();
    const r = await e.f.as("mozo").mutation(api.cobrar, { mesaId: e.mesa3, medio: "efectivo", clave: clave() });
    expect(r.total).toBe(390000);
    expect(await bill(e)).toMatchObject({ pagado: 390000, saldo: 0 });
  });
});

describe("S12: el comensal no ve la promo por ítem", () => {
  it("la cuenta del comensal lleva el descuento pero no el campo promo; la del personal sí", async () => {
    const e = await escena();
    await promo(e);
    await enviar(e.f, e.mesa3, [flanX(e)]);
    const qr = await e.f.t.run(async (ctx) => (await ctx.db.get(e.mesa3))!.qrId);
    const { token } = await e.f.t.mutation(api.solicitar, { qrId: qr, dispositivo: "dispositivo-a-0001" });
    const acceso = await e.f.t.run(async (ctx) => (await ctx.db.query("tableAccesses").collect()).find((a) => a.dispositivo === "dispositivo-a-0001"));
    await e.f.as("mozo").mutation(api.aceptar, { accesoId: acceso!._id });
    const comensal = (await e.f.t.query(api.cuentaComensal, { qrId: qr, token }))!;
    expect(comensal).toMatchObject({ consumo: 300000, descuentos: 60000, saldo: 240000 });
    expect(JSON.stringify(comensal)).not.toContain('"promo"');
    expect((comensal.items as Record<string, unknown>[]).length).toBeGreaterThan(0);
    expect((comensal.items as Record<string, unknown>[]).every((i) => !("promo" in i))).toBe(true);
    expect((await bill(e)).items[0].promo).toEqual({ nombre: "Promo de flan", tipo: "porcentaje", valor: 20, descuento: 60000 });
  });
});


describe("R4 S9: recontar tras anular usa lo que dicen los snapshots, no la promo de hoy", () => {
  const campos = (e: E, over: Args) => ({
    nombre: "Promo de flan",
    tipo: "dosPorUno",
    valor: 0,
    alcance: "producto",
    productIds: [e.c.flan],
    vigenciaDesde: "2026-11-01",
    vigenciaHasta: "2026-11-30",
    dias: [4],
    horaDesde: "20:00",
    horaHasta: "23:00",
    ...over,
  });
  const tres = async (e: E) => {
    const o1 = await enviar(e.f, e.mesa3, [flanX(e)]);
    const o2 = await enviar(e.f, e.mesa3, [flanX(e)]);
    const o3 = await enviar(e.f, e.mesa3, [flanX(e)]);
    return [o1, o2, o3] as const;
  };
  const promoDeItem = async (e: E, o: Id<"orders">) => (await itemsOrden(e.f, o))[0].promo;

  async function verificar(e: E, id: Id<"promos">, [o1, o2, o3]: readonly Id<"orders">[]) {
    await anular(e, (await itemsOrden(e.f, o2))[0]._id);
    expect(await promoDeItem(e, o1)).toBeUndefined();
    // The third unit pairs with the first one under the 2x1 that was loaded: stored values, no refreshed name or valor.
    expect(await promoDeItem(e, o3)).toEqual({
      promoId: id,
      nombre: "Promo de flan",
      tipo: "dosPorUno",
      valor: 0,
      descuentoPorUnidad: [300000],
      descuentoTotal: 300000,
      unidadesBonificadas: 1,
    });
    expect(await usos(e.f, id)).toBe(1);
    expect(await bill(e)).toMatchObject({ consumo: 600000, descuentos: 300000, saldo: 300000 });
  }

  it("editar la promo activa a 50 % no re-precia las otras unidades al anular una", async () => {
    const e = await escena();
    const id = await promo(e, { tipo: "dosPorUno", valor: 0 });
    const ords = await tres(e);
    expect(await usos(e.f, id)).toBe(1);
    await e.f.as("dueno").mutation(mut("promos:actualizar"), { promoId: id, ...campos(e, { tipo: "porcentaje", valor: 50, nombre: "Otro nombre", alcance: "cuenta", productIds: undefined }) });
    await verificar(e, id, ords);
  });

  it("con la promo pausada el par se recalcula igual entre las unidades cargadas", async () => {
    const e = await escena();
    const id = await promo(e, { tipo: "dosPorUno", valor: 0 });
    const ords = await tres(e);
    await e.f.as("dueno").mutation(api.estadoPromo, { promoId: id, estado: "pausada" });
    await verificar(e, id, ords);
  });

  it("con la promo vencida el par se recalcula igual y nunca se agrega a un ítem que no la tenía", async () => {
    const e = await escena();
    const id = await promo(e, { tipo: "dosPorUno", valor: 0 });
    const ords = await tres(e);
    await e.f.t.run((ctx) => ctx.db.patch(id, { estado: "vencida", vigenciaHasta: "2026-11-01" }));
    await verificar(e, id, ords);
  });

  it("un ítem cargado sin la promo (fuera de franja) no la recibe al anular otra unidad", async () => {
    const e = await escena();
    const id = await promo(e, { tipo: "dosPorUno", valor: 0 });
    const o1 = await enviar(e.f, e.mesa3, [flanX(e)]);
    const o2 = await enviar(e.f, e.mesa3, [flanX(e)]);
    vi.setSystemTime(ar("2026-11-19T23:30"));
    const o3 = await enviar(e.f, e.mesa3, [flanX(e)]);
    expect(await promoDeItem(e, o3)).toBeUndefined();
    await anular(e, (await itemsOrden(e.f, o1))[0]._id);
    expect(await promoDeItem(e, o3)).toBeUndefined();
    expect(await promoDeItem(e, o2)).toBeUndefined();
    expect(await usos(e.f, id)).toBe(0);
  });

  it("con tope 1 y dos pares cargados, anular una unidad del primero deja 0 ≤ usos ≤ 1 y una sola unidad gratis", async () => {
    const e = await escena();
    const id = await promo(e, { tipo: "dosPorUno", valor: 0, limiteUsos: 1 });
    const ords = [];
    for (let k = 0; k < 4; k++) ords.push(await enviar(e.f, e.mesa3, [flanX(e)]));
    expect(await usos(e.f, id)).toBe(1);
    await anular(e, (await itemsOrden(e.f, ords[0]))[0]._id);
    const u = await usos(e.f, id);
    expect(u).toBeGreaterThanOrEqual(0);
    expect(u).toBeLessThanOrEqual(1);
    const items = await e.f.t.run((ctx) => ctx.db.query("orderItems").collect());
    const gratis = items.filter((i) => !i.anulado && i.promo !== undefined);
    expect(gratis).toHaveLength(u);
    expect(await bill(e)).toMatchObject({ consumo: 900000, descuentos: 300000 * u });
  });

  it("cancelar un pedido con unidades 2x1 recalcula el resto y los usos", async () => {
    const e = await escena();
    const id = await promo(e, { tipo: "dosPorUno", valor: 0 });
    const o1 = await enviar(e.f, e.mesa3, [flanX(e)]);
    const o2 = await enviar(e.f, e.mesa3, [flanX(e, 2)]);
    const o3 = await enviar(e.f, e.mesa3, [flanX(e)]);
    // units: 1 | 2 (free) 3 | 4 (free)
    expect((await itemsOrden(e.f, o2))[0].promo).toMatchObject({ descuentoPorUnidad: [300000, 0] });
    expect((await itemsOrden(e.f, o3))[0].promo).toMatchObject({ descuentoPorUnidad: [300000] });
    expect(await usos(e.f, id)).toBe(2);
    await e.f.as("encargado").mutation(mut("orders:cancelar"), { orderId: o2, motivo: "error" });
    expect(await promoDeItem(e, o1)).toBeUndefined();
    expect(await promoDeItem(e, o3)).toMatchObject({ descuentoPorUnidad: [300000] });
    expect(await usos(e.f, id)).toBe(1);
    expect(await bill(e)).toMatchObject({ consumo: 600000, descuentos: 300000 });
  });

  it("tres unidades, anular la segunda: la gratis pasa a la tercera", async () => {
    const e = await escena();
    const id = await promo(e, { tipo: "dosPorUno", valor: 0 });
    const [o1, o2, o3] = await tres(e);
    expect(await promoDeItem(e, o2)).toBeDefined();
    await anular(e, (await itemsOrden(e.f, o2))[0]._id);
    expect(await promoDeItem(e, o1)).toBeUndefined();
    expect(await promoDeItem(e, o3)).toMatchObject({ promoId: id });
    expect(await usos(e.f, id)).toBe(1);
  });
});

describe("S4: la identidad de la cuenta con promo, descuento del personal y pago por ítems", () => {
  it("consumo - descuentos = pagado + enProceso + saldo en cada paso", async () => {
    const e = await escena();
    await promo(e);
    const o = await enviar(e.f, e.mesa3, [flanX(e), agua(e.c)]);
    const [flanItem] = await itemsOrden(e.f, o);
    const identidad = (b: Awaited<ReturnType<typeof bill>>) => expect(b.consumo - b.descuentos).toBe(b.pagado + b.enProceso + b.saldo);
    identidad(await bill(e));
    await e.f.as("mozo").mutation(api.aplicar, base(e.mesa3, e.f.users.dueno, { alcance: "item", itemId: flanItem._id, valor: 10 }));
    const b1 = await bill(e);
    expect(b1).toMatchObject({ consumo: 450000, descuentos: 84000, saldo: 366000 });
    identidad(b1);
    const cobro = await e.f.as("mozo").mutation(api.cobrarManual, { mesaId: e.mesa3, medio: "efectivo", clave: clave(), forma: "items", seleccion: [{ itemId: flanItem._id, numerador: 1, denominador: 1 }] });
    expect(cobro.monto).toBe(216000);
    const b2 = await bill(e);
    expect(b2).toMatchObject({ pagado: 216000, saldo: 150000 });
    identidad(b2);
  });
});

describe("S12: la cuenta del comensal con personas", () => {
  it("ni los ítems ni porPersona llevan promo, y descuento incluye el dinero de la promo", async () => {
    const e = await escena();
    await promo(e);
    const o = await enviar(e.f, e.mesa3, [flanX(e), agua(e.c)]);
    const [flanItem] = await itemsOrden(e.f, o);
    const { id: personaId } = await e.f.as("mozo").mutation(mut<{ id: Id<"sessionPersons"> }>("personas:crear"), { mesaId: e.mesa3, nombre: "Ana" });
    await e.f.as("mozo").mutation(mut("personas:asignar"), { mesaId: e.mesa3, itemId: flanItem._id, personaIds: [personaId] });
    const qr = await e.f.t.run(async (ctx) => (await ctx.db.get(e.mesa3))!.qrId);
    const { token } = await e.f.t.mutation(api.solicitar, { qrId: qr, dispositivo: "dispositivo-a-0001" });
    const acceso = await e.f.t.run(async (ctx) => (await ctx.db.query("tableAccesses").collect()).find((a) => a.dispositivo === "dispositivo-a-0001"));
    await e.f.as("mozo").mutation(api.aceptar, { accesoId: acceso!._id });
    const c = (await e.f.t.query(api.cuentaComensal, { qrId: qr, token }))! as unknown as { items: Record<string, unknown>[]; porPersona?: unknown; descuentos: number };
    expect(c.porPersona).toBeDefined();
    expect(c.items[0]).toMatchObject({ descuento: 60000 });
    expect(c.items.every((i) => !("promo" in i))).toBe(true);
    expect(JSON.stringify(c)).not.toContain('"promo"');
    expect(c.descuentos).toBe(60000);
  });
});

describe("L10 S11: guardar activa la promo, sin pasar por cambiarEstado", () => {
  it("la promo recién creada aplica en la comanda del mozo dentro de su franja", async () => {
    const e = await escena();
    const { id } = await e.f.as("dueno").mutation(api.crearPromo, {
      nombre: "Recién guardada",
      tipo: "porcentaje",
      valor: 20,
      alcance: "producto",
      productIds: [e.c.flan],
      vigenciaDesde: "2026-11-01",
      vigenciaHasta: "2026-11-30",
      dias: [4],
      horaDesde: "20:00",
      horaHasta: "23:00",
    });
    expect((await promoDe(e.f, id)).estado).toBe("activa");
    const o = await enviar(e.f, e.mesa3, [flanX(e)]);
    expect((await itemsOrden(e.f, o))[0].promo).toMatchObject({ promoId: id, descuentoTotal: 60000 });
    expect(await usos(e.f, id)).toBe(1);
  });
});

describe("S14: una promo borrada no aplica más, pero lo ya cargado se queda", () => {
  const borrar = (e: E, id: Id<"promos">) => e.f.as("dueno").mutation(mut("promos:eliminar"), { promoId: id });

  it("un ítem cargado antes conserva su promo y los totales; uno nuevo ya no la recibe", async () => {
    const e = await escena();
    const id = await promo(e);
    const o = await enviar(e.f, e.mesa3, [flanX(e)]);
    const antes = await bill(e);
    expect(antes).toMatchObject({ consumo: 300000, descuentos: 60000 });
    await borrar(e, id);
    expect(await bill(e)).toEqual(antes);
    expect((await itemsOrden(e.f, o))[0].promo).toMatchObject({ promoId: id, nombre: "Promo de flan", descuentoTotal: 60000 });
    const o2 = await enviar(e.f, e.mesa3, [flanX(e)]);
    expect((await itemsOrden(e.f, o2))[0].promo).toBeUndefined();
    expect(await usos(e.f, id)).toBe(1);
    expect(await bill(e)).toMatchObject({ consumo: 600000, descuentos: 60000 });
  });

  it("también por orders:agregarItems no aplica", async () => {
    const e = await escena();
    const id = await promo(e);
    const o = await enviar(e.f, e.mesa3, [agua(e.c)]);
    await borrar(e, id);
    await e.f.as("mozo").mutation(api.agregarItems, { orderId: o, items: [flanX(e)] });
    expect((await itemsOrden(e.f, o)).find((i) => i.nombre === "Flan")!.promo).toBeUndefined();
    expect(await usos(e.f, id)).toBe(0);
  });

  it("si hay otra promo viva, el ítem nuevo recibe esa y no la borrada", async () => {
    const e = await escena();
    const grande = await promo(e, { valor: 50, nombre: "Grande" });
    const chica = await promo(e, { valor: 10, nombre: "Chica" });
    await borrar(e, grande);
    const o = await enviar(e.f, e.mesa3, [flanX(e)]);
    expect((await itemsOrden(e.f, o))[0].promo).toMatchObject({ promoId: chica, descuentoTotal: 30000 });
  });

  it("anular después de borrar recalcula el 2x1 con los snapshots, sin error y sin tocar el resto", async () => {
    const e = await escena();
    const id = await promo(e, { tipo: "dosPorUno", valor: 0 });
    await enviar(e.f, e.mesa3, [flanX(e)]);
    const o2 = await enviar(e.f, e.mesa3, [flanX(e)]);
    const o3 = await enviar(e.f, e.mesa3, [flanX(e)]);
    expect(await usos(e.f, id)).toBe(1);
    await borrar(e, id);
    expect(await bill(e)).toMatchObject({ consumo: 900000, descuentos: 300000 });
    await anular(e, (await itemsOrden(e.f, o2))[0]._id);
    // The free unit moves to the third one, as it would with a live promo.
    expect((await itemsOrden(e.f, o3))[0].promo).toMatchObject({ promoId: id, descuentoPorUnidad: [300000] });
    expect(await bill(e)).toMatchObject({ consumo: 600000, descuentos: 300000, saldo: 300000 });
    expect(await usos(e.f, id)).toBe(1);
    expect((await promoDe(e.f, id)).eliminada).toBe(true);
  });

  it("anular el único ítem bonificado de una promo borrada devuelve el uso sin romper", async () => {
    const e = await escena();
    const id = await promo(e);
    const o = await enviar(e.f, e.mesa3, [flanX(e)]);
    await borrar(e, id);
    await anular(e, (await itemsOrden(e.f, o))[0]._id);
    expect(await usos(e.f, id)).toBe(0);
    expect(await bill(e)).toMatchObject({ consumo: 0, descuentos: 0 });
  });

  it("cancelar el pedido con la unidad gratis de una promo borrada la recalcula sin error", async () => {
    const e = await escena();
    const id = await promo(e, { tipo: "dosPorUno", valor: 0 });
    await enviar(e.f, e.mesa3, [flanX(e)]);
    const o2 = await enviar(e.f, e.mesa3, [flanX(e)]);
    await borrar(e, id);
    await e.f.as("encargado").mutation(mut("orders:cancelar"), { orderId: o2, motivo: "error" });
    expect(await usos(e.f, id)).toBe(0);
    expect(await bill(e)).toMatchObject({ consumo: 300000, descuentos: 0 });
  });
});

/** The diner's bill for the table (opens an access like the S12 tests do). */
async function billComensal(e: E) {
  const qr = await e.f.t.run(async (ctx) => (await ctx.db.get(e.mesa3))!.qrId);
  const { token } = await e.f.t.mutation(api.solicitar, { qrId: qr, dispositivo: "dispositivo-a-0001" });
  const acceso = await e.f.t.run(async (ctx) => (await ctx.db.query("tableAccesses").collect()).find((a) => a.dispositivo === "dispositivo-a-0001"));
  await e.f.as("mozo").mutation(api.aceptar, { accesoId: acceso!._id });
  return (await e.f.t.query(api.cuentaComensal, { qrId: qr, token }))! as unknown as { promos?: unknown; descuentos: number; saldo: number; items: Record<string, unknown>[] };
}

describe("promos-2x1-claro S5 L5 S7: una línea de descuento por cada promo aplicada", () => {
  it("2x1: una entrada con el dinero del par; el total de la cuenta no cambia", async () => {
    const e = await escena();
    await promo(e, { tipo: "dosPorUno", valor: 0 });
    await enviar(e.f, e.mesa3, [flanX(e)]);
    expect((await bill(e)).promos).toBeUndefined();
    await enviar(e.f, e.mesa3, [flanX(e)]);
    const b = await bill(e);
    expect(b.promos).toEqual([{ nombre: "Promo de flan", tipo: "dosPorUno", descuento: 300000 }]);
    expect(b).toMatchObject({ consumo: 600000, descuentos: 300000, saldo: 300000 });
    const c = await billComensal(e);
    expect(c.promos).toEqual([{ nombre: "Promo de flan", tipo: "dosPorUno", descuento: 300000 }]);
    expect(c).toMatchObject({ descuentos: 300000, saldo: 300000 });
    expect(c.items.every((i) => !("promo" in i))).toBe(true);
  });

  it("porcentaje y monto: cada promo tiene su entrada, sumada por promo, y los totales quedan igual", async () => {
    const e = await escena();
    await promo(e);
    await enviar(e.f, e.mesa3, [flanX(e, 2)]);
    const b = await bill(e);
    expect(b.promos).toEqual([{ nombre: "Promo de flan", tipo: "porcentaje", descuento: 120000 }]);
    expect(b).toMatchObject({ consumo: 600000, descuentos: 120000, saldo: 480000 });
    const e2 = await escena();
    await promo(e2, { nombre: "Mil menos", tipo: "monto", valor: 100000 });
    await enviar(e2.f, e2.mesa3, [flanX(e2, 2)]);
    const b2 = await bill(e2);
    expect(b2.promos).toEqual([{ nombre: "Mil menos", tipo: "monto", descuento: 200000 }]);
    expect(b2).toMatchObject({ consumo: 600000, descuentos: 200000, saldo: 400000 });
  });

  it("anular una unidad del par 2x1: ya no hay entrada 2x1 y descuentos coincide", async () => {
    const e = await escena();
    await promo(e, { tipo: "dosPorUno", valor: 0 });
    await enviar(e.f, e.mesa3, [flanX(e)]);
    const o2 = await enviar(e.f, e.mesa3, [flanX(e)]);
    expect((await bill(e)).promos).toHaveLength(1);
    await anular(e, (await itemsOrden(e.f, o2))[0]._id);
    const b = await bill(e);
    expect(b.promos).toBeUndefined();
    expect(b).toMatchObject({ consumo: 300000, descuentos: 0, saldo: 300000 });
  });

  it("un porcentaje cargado en dos pedidos de la misma mesa: una sola entrada con la suma", async () => {
    const e = await escena();
    await promo(e);
    await enviar(e.f, e.mesa3, [flanX(e)]);
    await enviar(e.f, e.mesa3, [flanX(e, 2)]);
    const b = await bill(e);
    expect(b.promos).toEqual([{ nombre: "Promo de flan", tipo: "porcentaje", descuento: 180000 }]);
    expect(b).toMatchObject({ consumo: 900000, descuentos: 180000, saldo: 720000 });
  });

  it("sin promo no hay campo promos", async () => {
    const e = await escena();
    await enviar(e.f, e.mesa3, [flanX(e)]);
    expect((await bill(e)).promos).toBeUndefined();
  });
});
