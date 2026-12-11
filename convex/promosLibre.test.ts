// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Doc, Id } from "./_generated/dataModel";
import { MENSAJES_PROMO } from "./_lib/promos";
import { expectError, expectRejectedUnchanged, type Fixture } from "./_test/access.fixture";
import { api as d, base, clave, cuenta, flan, itemsDe, salon } from "./_test/descuentos.helper";
import { ar } from "./_test/reservas.helper";

/**
 * promo-libre T1 (S1-S5, ADR-013): the promo type `libre` (a fixed amount per person). Every call goes through the public API.
 * 2026-11-19 is a Thursday (dia 4).
 */

type Args = Record<string, unknown>;
const mut = <R = unknown>(name: string) => makeFunctionReference<"mutation", Args, R>(name);
const qry = <R = unknown>(name: string) => makeFunctionReference<"query", Args, R>(name);

const api = {
  ...d,
  crearPromo: mut<{ id: Id<"promos">; avisos: unknown[] }>("promos:crear"),
  estadoPromo: mut("promos:cambiarEstado"),
  obtenerPromo: qry<Record<string, unknown>>("promos:obtener"),
  vistaPrevia: qry<{ ejemplos: unknown[]; avisos: unknown[] }>("promos:vistaPreviaPromo"),
  agregarItems: mut("orders:agregarItems"),
  cancelar: mut("orders:cancelar"),
  asignar: mut("personas:asignar"),
  cuentaPorPersona: qry<{ porPersona: { personas: { nombre: string; subtotal: number }[] } } | null>("comandas:cuenta"),
};

const JUEVES_2100 = ar("2026-11-19T21:00");
const POR_PERSONA = 2500000;

const MSG = {
  sinLibre: "La mesa no tiene la libre cargada: cargala antes de marcar ítems «por la libre».",
  noElegible: (producto: string) => `"${producto}" no entra en la libre "Pizza libre".`,
  fueraDeHorario: 'La libre "Pizza libre" está fuera de su horario.',
  inactiva: 'La libre "Pizza libre" no está activa.',
  noExiste: "Esa promo libre no existe.",
  cantidad: "La cantidad tiene que ser un número entero de 1 a 99.",
  anular: "No se puede anular la libre: la mesa tiene ítems cargados «por la libre». Anulá primero esos ítems.",
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(JUEVES_2100);
});
afterEach(() => vi.useRealTimers());

/** convex-test keeps Date monotonic: set the time before `setup`. */
async function escena() {
  vi.setSystemTime(JUEVES_2100);
  return salon();
}
type E = Awaited<ReturnType<typeof escena>>;

/** An active libre: Thursdays 20-23 h in November, $ 25.000 per person, flan and milanesa eligible. */
async function libre(e: E, over: Args = {}) {
  const { id } = await e.f.as("dueno").mutation(api.crearPromo, {
    nombre: "Pizza libre",
    tipo: "libre",
    valor: POR_PERSONA,
    alcance: "producto",
    productIds: [e.c.flan, e.c.milanesa],
    vigenciaDesde: "2026-11-01",
    vigenciaHasta: "2026-11-30",
    dias: [4],
    horaDesde: "20:00",
    horaHasta: "23:00",
    ...over,
  });
  return id;
}
/** A 20 % promo over the flan (another, automatic type), same days. */
async function descuentoFlan(e: E, over: Args = {}) {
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
  return id;
}

const promoDe = (f: Fixture, id: Id<"promos">) => f.t.run((ctx) => ctx.db.get(id)) as Promise<Doc<"promos">>;
const todasLasItems = (f: Fixture) => f.t.run((ctx) => ctx.db.query("orderItems").collect());
/** Everything a load or void could touch, to prove a rejection changed nothing (the fixture snapshot lacks promos and discounts). */
const estado = async (f: Fixture) => ({
  ...(await f.snapshot()),
  promos: await f.t.run((ctx) => ctx.db.query("promos").collect()),
  discounts: await f.t.run((ctx) => ctx.db.query("discounts").collect()),
});
async function rechazada(e: E, call: () => Promise<unknown>, code: string, message: string) {
  const antes = await estado(e.f);
  await expectError(call(), code, message);
  expect(await estado(e.f)).toEqual(antes);
}

const send = (e: E, items: Args[], libres?: Args[], extra: Args = {}) =>
  e.f.as("mozo").mutation(api.enviar, { mesaId: e.mesa3, clave: clave(), items, ...(libres === undefined ? {} : { libres }), ...extra });
const cargarLibre = async (e: E, promoId: Id<"promos">, cantidad = 2, extra: Args = {}) => (await send(e, [], [{ promoId, cantidad, ...extra }])).id;
const porLaLibre = (e: E, cantidad = 1, productId: Id<"products"> = e.c.flan) => ({ productId, opciones: productId === e.c.milanesa ? [e.c.jugosa] : [], cantidad, porLaLibre: true });
const anular = (e: E, itemId: Id<"orderItems">) => e.f.as("encargado").mutation(api.anularItem, { itemId, motivo: "se equivocó" });
const auditoria = (f: Fixture, accion: string) => f.t.run(async (ctx) => (await ctx.db.query("auditLog").collect()).filter((r) => r.accion === accion));

describe("S1 S3 S5: crear y validar la promo libre", () => {
  it("la crea activa con monto por persona, productos y franja, sin tope de usos, y la audita", async () => {
    const e = await escena();
    const id = await libre(e);
    expect(await e.f.as("dueno").query(api.obtenerPromo, { promoId: id })).toMatchObject({
      id,
      nombre: "Pizza libre",
      tipo: "libre",
      valor: POR_PERSONA,
      alcance: "producto",
      productIds: [e.c.flan, e.c.milanesa],
      limiteUsos: null,
      usosUsados: 0,
      estado: "activa",
      dias: [4],
      horaDesde: "20:00",
      horaHasta: "23:00",
    });
    expect(await auditoria(e.f, "promos.create")).toHaveLength(1);
  });

  it("acepta alcance por categoría", async () => {
    const e = await escena();
    const id = await libre(e, { alcance: "categoria", productIds: undefined, categoryIds: [e.c.cat] });
    expect(await e.f.as("dueno").query(api.obtenerPromo, { promoId: id })).toMatchObject({ alcance: "categoria", categoryIds: [e.c.cat] });
  });

  it("rechaza lo inválido con mensaje claro y no guarda nada", async () => {
    const e = await escena();
    const crear = (over: Args) => () =>
      e.f.as("dueno").mutation(api.crearPromo, { nombre: "Pizza libre", tipo: "libre", valor: POR_PERSONA, alcance: "producto", productIds: [e.c.flan], vigenciaDesde: "2026-11-01", vigenciaHasta: "2026-11-30", dias: [4], horaDesde: "20:00", horaHasta: "23:00", ...over });
    const casos: [Args, string][] = [
      [{ valor: 0 }, MENSAJES_PROMO.monto],
      [{ valor: 1.5 }, MENSAJES_PROMO.monto],
      [{ valor: undefined }, MENSAJES_PROMO.monto],
      [{ alcance: "cuenta" }, "La libre se arma con productos o categorías, no con toda la cuenta."],
      [{ limiteUsos: 10 }, "La libre no tiene límite de usos."],
      [{ productIds: [] }, MENSAJES_PROMO.alcanceProductos],
      [{ horaDesde: "23:00", horaHasta: "20:00" }, MENSAJES_PROMO.horario],
      [{ dias: [] }, MENSAJES_PROMO.dias],
      [{ vigenciaDesde: "2026-12-01", vigenciaHasta: "2026-11-01" }, MENSAJES_PROMO.vigencia],
    ];
    for (const [over, mensaje] of casos) await rechazada(e, crear(over), "INVALID_INPUT", mensaje);
    expect(await e.f.t.run((ctx) => ctx.db.query("promos").collect())).toHaveLength(0);
  });

  it("actualizar aplica las mismas reglas", async () => {
    const e = await escena();
    const id = await libre(e);
    const campos = { nombre: "Pizza libre", tipo: "libre", valor: POR_PERSONA, alcance: "producto", productIds: [e.c.flan], vigenciaDesde: "2026-11-01", vigenciaHasta: "2026-11-30", dias: [4], horaDesde: "20:00", horaHasta: "23:00" };
    await rechazada(e, () => e.f.as("dueno").mutation(mut("promos:actualizar"), { promoId: id, ...campos, limiteUsos: 5 }), "INVALID_INPUT", "La libre no tiene límite de usos.");
    await e.f.as("dueno").mutation(mut("promos:actualizar"), { promoId: id, ...campos, valor: 3000000 });
    expect((await promoDe(e.f, id)).valor).toBe(3000000);
  });

  it("la vista previa de una libre no avisa 'regala' ni 'superpuesta'", async () => {
    const e = await escena();
    await descuentoFlan(e);
    const r = await e.f.as("dueno").query(api.vistaPrevia, { nombre: "Pizza libre", tipo: "libre", valor: POR_PERSONA, alcance: "producto", productIds: [e.c.flan], vigenciaDesde: "2026-11-01", vigenciaHasta: "2026-11-30", dias: [4], horaDesde: "20:00", horaHasta: "23:00" });
    expect(r.avisos).toEqual([]);
  });
});

describe("S2 L3d L3e: el motor automático nunca aplica una libre", () => {
  it("un producto elegible cargado a precio normal no recibe nada de la libre y no suma usos", async () => {
    const e = await escena();
    const id = await libre(e);
    const o = await send(e, [flan(e.c)]);
    const [item] = await itemsDe(e.f, o.id);
    expect(item).toMatchObject({ precioUnitario: 300000, cantidad: 1 });
    expect(item.promo).toBeUndefined();
    expect(item.promosDosPorUno).toBeUndefined();
    expect(item.libre).toBeUndefined();
    expect((await promoDe(e.f, id)).usosUsados).toBe(0);
    expect(await cuenta(e.f, e.mesa3)).toMatchObject({ consumo: 300000, descuentos: 0 });
  });

  it("con otra promo automática activa, el producto a precio normal sigue recibiéndola (L3e)", async () => {
    const e = await escena();
    await libre(e);
    const otra = await descuentoFlan(e);
    const o = await send(e, [flan(e.c)]);
    const [item] = await itemsDe(e.f, o.id);
    expect(item.promo).toMatchObject({ promoId: otra, descuentoTotal: 60000 });
    expect((await promoDe(e.f, otra)).usosUsados).toBe(1);
  });

  it("el ítem de la libre no recibe ninguna promo automática", async () => {
    const e = await escena();
    const id = await libre(e);
    const otra = await descuentoFlan(e, { alcance: "cuenta", productIds: undefined, tipo: "monto", valor: 1000 });
    const orden = await cargarLibre(e, id, 2);
    const [item] = await itemsDe(e.f, orden);
    expect(item.promo).toBeUndefined();
    expect(item.promosDosPorUno).toBeUndefined();
    expect((await promoDe(e.f, otra)).usosUsados).toBe(0);
    expect(item.precioUnitario).toBe(POR_PERSONA);
  });
});

describe("S3 L3a L3b: cargar la libre por persona", () => {
  it("crea el ítem con el precio fijo, cantidad = personas, snapshot y sin pasar por cocina", async () => {
    const e = await escena();
    const id = await libre(e);
    const orden = await cargarLibre(e, id, 3);
    const [item] = await itemsDe(e.f, orden);
    expect(item).toMatchObject({
      nombre: "Pizza libre",
      precioUnitario: POR_PERSONA,
      cantidad: 3,
      variantes: [],
      sectores: [],
      estadoPreparacion: "entregado",
      anulado: false,
      libre: { promoId: id, nombre: "Pizza libre", rol: "cobro" },
    });
    expect(item.productId).toBeUndefined();
    expect(await cuenta(e.f, e.mesa3)).toMatchObject({ consumo: 3 * POR_PERSONA, descuentos: 0, saldo: 3 * POR_PERSONA });
    expect((await promoDe(e.f, id)).usosUsados).toBe(0);
  });

  it("se puede cargar junto con productos normales, y a nombre de una persona", async () => {
    const e = await escena();
    const id = await libre(e);
    const { id: orden } = await send(e, [flan(e.c)], [{ promoId: id, cantidad: 2, persona: { nombre: "Ana" } }]);
    const items = await itemsDe(e.f, orden);
    expect(items).toHaveLength(2);
    const l = items.find((i) => i.libre !== undefined)!;
    const persona = await e.f.t.run(async (ctx) => (await ctx.db.query("sessionPersons").collect())[0]);
    expect(persona.nombre).toBe("Ana");
    expect(l.personaIds).toEqual([persona._id]);
    expect(l.pedidoPor).toBe(persona._id);
    expect(await cuenta(e.f, e.mesa3)).toMatchObject({ consumo: 300000 + 2 * POR_PERSONA });
  });

  it("se asigna a las personas como cualquier ítem: cada una paga su libre", async () => {
    const e = await escena();
    const id = await libre(e);
    const orden = await cargarLibre(e, id, 1);
    const a = (await e.f.as("mozo").mutation(mut<{ id: Id<"sessionPersons"> }>("personas:crear"), { mesaId: e.mesa3, nombre: "Ana" })).id;
    const [item] = await itemsDe(e.f, orden);
    await e.f.as("mozo").mutation(api.asignar, { mesaId: e.mesa3, itemId: item._id, personaIds: [a] });
    const b = await e.f.as("mozo").query(api.cuentaPorPersona, { mesaId: e.mesa3 });
    expect(b!.porPersona.personas.map((p) => [p.nombre, p.subtotal])).toEqual([["Ana", POR_PERSONA]]);
  });

  it("también se carga con orders:agregarItems sobre un pedido abierto", async () => {
    const e = await escena();
    const id = await libre(e);
    const o = await send(e, [flan(e.c)]);
    await e.f.as("mozo").mutation(api.agregarItems, { orderId: o.id, items: [], libres: [{ promoId: id, cantidad: 2 }] });
    const items = await itemsDe(e.f, o.id);
    expect(items.find((i) => i.libre !== undefined)).toMatchObject({ precioUnitario: POR_PERSONA, cantidad: 2, agregado: true, libre: { rol: "cobro" } });
  });

  it("rechaza (con la comanda intacta) una promo que no es libre, que no existe, inactiva, fuera de horario o con cantidad inválida", async () => {
    const e = await escena();
    const id = await libre(e);
    const otra = await descuentoFlan(e);
    await rechazada(e, () => send(e, [], [{ promoId: otra, cantidad: 1 }]), "CONFLICT", MSG.noExiste);
    await rechazada(e, () => send(e, [], [{ promoId: id, cantidad: 0 }]), "INVALID_INPUT", MSG.cantidad);
    await rechazada(e, () => send(e, [], [{ promoId: id, cantidad: 100 }]), "INVALID_INPUT", MSG.cantidad);
    await rechazada(e, () => send(e, [flan(e.c)], [{ promoId: id, cantidad: 1.5 }]), "INVALID_INPUT", MSG.cantidad);
    await e.f.as("dueno").mutation(api.estadoPromo, { promoId: id, estado: "pausada" });
    await rechazada(e, () => send(e, [flan(e.c)], [{ promoId: id, cantidad: 1 }]), "CONFLICT", MSG.inactiva);
    await e.f.as("dueno").mutation(api.estadoPromo, { promoId: id, estado: "activa" });
    vi.setSystemTime(ar("2026-11-19T23:30"));
    await rechazada(e, () => send(e, [flan(e.c)], [{ promoId: id, cantidad: 1 }]), "CONFLICT", MSG.fueraDeHorario);
    expect(await todasLasItems(e.f)).toHaveLength(0);
  });

  it("una comanda sin ítems ni libres sigue rechazada", async () => {
    const e = await escena();
    await rechazada(e, () => send(e, []), "INVALID_INPUT", "El pedido tiene que tener al menos un ítem.");
  });
});

describe("S2 L3c: cargar un producto 'por la libre'", () => {
  it("sale a $0 con el snapshot de la libre, sin promo, y la cuenta solo cobra la libre", async () => {
    const e = await escena();
    const id = await libre(e);
    const otra = await descuentoFlan(e);
    const { id: o } = await send(e, [porLaLibre(e, 2)], [{ promoId: id, cantidad: 2 }]);
    const item = (await itemsDe(e.f, o)).find((i) => i.libre?.rol === "porLaLibre")!;
    expect(item).toMatchObject({
      nombre: "Flan",
      precioUnitario: 0,
      cantidad: 2,
      productId: e.c.flan,
      sectores: [e.c.sectores.barra],
      estadoPreparacion: "pendiente",
      libre: { promoId: id, nombre: "Pizza libre", rol: "porLaLibre" },
    });
    expect(item.promo).toBeUndefined();
    expect(item.promosDosPorUno).toBeUndefined();
    expect((await promoDe(e.f, otra)).usosUsados).toBe(0);
    expect((await promoDe(e.f, id)).usosUsados).toBe(0);
    expect(await cuenta(e.f, e.mesa3)).toMatchObject({ consumo: 2 * POR_PERSONA, descuentos: 0, saldo: 2 * POR_PERSONA });
  });

  it("sin límite: se cargan cuantos pidan en varias comandas y con agregarItems, mientras dure el horario", async () => {
    const e = await escena();
    const id = await libre(e);
    await cargarLibre(e, id, 1);
    for (let k = 0; k < 3; k++) await send(e, [porLaLibre(e, 10)]);
    const o = (await send(e, [porLaLibre(e, 5, e.c.milanesa)])).id;
    await e.f.as("mozo").mutation(api.agregarItems, { orderId: o, items: [{ ...porLaLibre(e, 99) }] });
    const libres = (await todasLasItems(e.f)).filter((i) => i.libre?.rol === "porLaLibre");
    expect(libres.map((i) => [i.cantidad, i.precioUnitario])).toEqual([[10, 0], [10, 0], [10, 0], [5, 0], [99, 0]]);
    expect(await cuenta(e.f, e.mesa3)).toMatchObject({ consumo: POR_PERSONA });
    expect((await promoDe(e.f, id)).usosUsados).toBe(0);
  });

  it("el ítem por la libre queda a nombre de la persona y entra a cocina como cualquier ítem", async () => {
    const e = await escena();
    const id = await libre(e);
    await cargarLibre(e, id, 1);
    const { id: o } = await send(e, [porLaLibre(e)], undefined, { persona: { nombre: "Ana" } });
    const [item] = await itemsDe(e.f, o);
    expect(item.personaIds).toHaveLength(1);
    expect(item.estadoPreparacion).toBe("pendiente");
  });

  it("los pares de un 2x1 no cuentan los ítems por la libre", async () => {
    const e = await escena();
    const id = await libre(e);
    const dos = await descuentoFlan(e, { tipo: "dosPorUno", valor: undefined, nombre: "2x1 flan" });
    await cargarLibre(e, id, 1);
    await send(e, [porLaLibre(e, 1)]);
    const o = await send(e, [flan(e.c)]);
    const [item] = await itemsDe(e.f, o.id);
    expect(item.promo).toBeUndefined();
    expect(item.promosDosPorUno).toEqual([dos]);
    expect((await promoDe(e.f, dos)).usosUsados).toBe(0);
  });

  it("un producto elegible sin marcar sigue a precio normal aunque la mesa tenga la libre (L3e)", async () => {
    const e = await escena();
    const id = await libre(e);
    await cargarLibre(e, id, 1);
    const o = await send(e, [flan(e.c)]);
    const [item] = await itemsDe(e.f, o.id);
    expect(item).toMatchObject({ precioUnitario: 300000 });
    expect(item.libre).toBeUndefined();
    expect(await cuenta(e.f, e.mesa3)).toMatchObject({ consumo: POR_PERSONA + 300000 });
  });
});

describe("S2 S4 L3g: rechazos al cargar por la libre (CONFLICT, nada cambia)", () => {
  it("la mesa no tiene ítem de libre (comanda y agregarItems)", async () => {
    const e = await escena();
    await libre(e);
    const o = await send(e, [flan(e.c)]);
    await rechazada(e, () => send(e, [porLaLibre(e)]), "CONFLICT", MSG.sinLibre);
    await rechazada(e, () => e.f.as("mozo").mutation(api.agregarItems, { orderId: o.id, items: [porLaLibre(e)] }), "CONFLICT", MSG.sinLibre);
  });

  it("la libre de la mesa está anulada: ya no hay libre", async () => {
    const e = await escena();
    const id = await libre(e);
    const orden = await cargarLibre(e, id, 1);
    const [item] = await itemsDe(e.f, orden);
    await anular(e, item._id);
    await rechazada(e, () => send(e, [porLaLibre(e)]), "CONFLICT", MSG.sinLibre);
  });

  it("la libre de otra mesa no sirve", async () => {
    const e = await escena();
    const id = await libre(e);
    await e.f.as("mozo").mutation(api.abrir, { mesaId: e.mesa5, comensales: 2 });
    await send(e, [], [{ promoId: id, cantidad: 1 }]);
    await rechazada(e, () => e.f.as("mozo").mutation(api.enviar, { mesaId: e.mesa5, clave: clave(), items: [porLaLibre(e)] }), "CONFLICT", MSG.sinLibre);
  });

  it("el producto no es elegible (aunque la mesa tenga libre), también si es el único ítem de la comanda", async () => {
    const e = await escena();
    const id = await libre(e);
    await cargarLibre(e, id, 2);
    await rechazada(e, () => send(e, [flan(e.c), { productId: e.c.agua, opciones: [], cantidad: 1, porLaLibre: true }]), "CONFLICT", MSG.noElegible("Agua"));
    const o = await send(e, [flan(e.c)]);
    await rechazada(e, () => e.f.as("mozo").mutation(api.agregarItems, { orderId: o.id, items: [{ productId: e.c.agua, opciones: [], cantidad: 1, porLaLibre: true }] }), "CONFLICT", MSG.noElegible("Agua"));
  });

  it("se acaba el horario de la libre", async () => {
    const e = await escena();
    const id = await libre(e);
    await cargarLibre(e, id, 2);
    vi.setSystemTime(ar("2026-11-19T23:01"));
    await rechazada(e, () => send(e, [porLaLibre(e)]), "CONFLICT", MSG.fueraDeHorario);
  });

  it("la libre se pausó (no activa)", async () => {
    const e = await escena();
    const id = await libre(e);
    await cargarLibre(e, id, 2);
    await e.f.as("dueno").mutation(api.estadoPromo, { promoId: id, estado: "pausada" });
    await rechazada(e, () => send(e, [porLaLibre(e)]), "CONFLICT", MSG.inactiva);
  });

  it("la libre se borró (no activa)", async () => {
    const e = await escena();
    const id = await libre(e);
    await cargarLibre(e, id, 2);
    await e.f.as("dueno").mutation(mut("promos:eliminar"), { promoId: id });
    await rechazada(e, () => send(e, [porLaLibre(e)]), "CONFLICT", MSG.inactiva);
  });

  it("al terminar el horario lo ya cargado conserva sus precios (L3g)", async () => {
    const e = await escena();
    const id = await libre(e);
    await send(e, [porLaLibre(e)], [{ promoId: id, cantidad: 2 }]);
    vi.setSystemTime(ar("2026-11-20T10:00"));
    expect(await cuenta(e.f, e.mesa3)).toMatchObject({ consumo: 2 * POR_PERSONA, saldo: 2 * POR_PERSONA });
  });

  it("solo quien tiene el permiso de comanda (orders.create) carga por la libre", async () => {
    const e = await escena();
    const id = await libre(e);
    await cargarLibre(e, id, 1);
    await expectRejectedUnchanged(e.f, () => e.f.as("cocina").mutation(api.enviar, { mesaId: e.mesa3, clave: clave(), items: [porLaLibre(e)] }), "FORBIDDEN", "No tenés permiso para esto");
  });
});

describe("L3d: descuentos puntuales sobre el ítem de la libre", () => {
  it("el descuento del personal se aplica al ítem de la libre como a cualquier ítem", async () => {
    const e = await escena();
    const id = await libre(e);
    const orden = await cargarLibre(e, id, 2);
    const [item] = await itemsDe(e.f, orden);
    await e.f.as("mozo").mutation(api.aplicar, base(e.mesa3, e.f.users.dueno, { alcance: "item", itemId: item._id, tipo: "porcentaje", valor: 10 }));
    expect(await cuenta(e.f, e.mesa3)).toMatchObject({ consumo: 2 * POR_PERSONA, descuentos: 500000, saldo: 4500000 });
  });
});

describe("L3h L4: anular la libre con ítems por la libre activos", () => {
  async function conLibre() {
    const e = await escena();
    const id = await libre(e);
    const { id: o } = await send(e, [porLaLibre(e, 2)], [{ promoId: id, cantidad: 2 }]);
    const items = await itemsDe(e.f, o);
    return { e, id, o, cobro: items.find((i) => i.libre?.rol === "cobro")!, incluido: items.find((i) => i.libre?.rol === "porLaLibre")! };
  }

  it("rechaza anular el ítem de la libre y no cambia nada", async () => {
    const { e, cobro } = await conLibre();
    await rechazada(e, () => anular(e, cobro._id), "CONFLICT", MSG.anular);
    expect(await cuenta(e.f, e.mesa3)).toMatchObject({ consumo: 2 * POR_PERSONA });
  });

  it("rechaza cancelar el pedido que tiene la libre mientras quedan ítems por la libre en otro pedido", async () => {
    const e = await escena();
    const id = await libre(e);
    const orden = (await send(e, [flan(e.c)], [{ promoId: id, cantidad: 2 }])).id;
    await send(e, [porLaLibre(e)]);
    await rechazada(e, () => e.f.as("encargado").mutation(api.cancelar, { orderId: orden, motivo: "error" }), "CONFLICT", MSG.anular);
  });

  it("permite anular la libre si se anulan antes los ítems por la libre", async () => {
    const { e, cobro, incluido } = await conLibre();
    await anular(e, incluido._id);
    await anular(e, cobro._id);
    expect(await cuenta(e.f, e.mesa3)).toMatchObject({ consumo: 0 });
  });

  it("permite cancelar el pedido que contiene la libre y los ítems por la libre juntos", async () => {
    const { e, o } = await conLibre();
    await e.f.as("encargado").mutation(api.cancelar, { orderId: o, motivo: "error" });
    expect(await cuenta(e.f, e.mesa3)).toMatchObject({ consumo: 0 });
  });

  it("permite anular una libre si queda otra libre de la misma promo en la mesa", async () => {
    const { e, id, cobro } = await conLibre();
    await cargarLibre(e, id, 1);
    await anular(e, cobro._id);
    expect(await cuenta(e.f, e.mesa3)).toMatchObject({ consumo: POR_PERSONA });
  });

  it("anular un ítem por la libre no toca la libre ni los contadores", async () => {
    const { e, id, cobro, incluido } = await conLibre();
    await anular(e, incluido._id);
    const filas = await todasLasItems(e.f);
    expect(filas.find((i) => i._id === cobro._id)!.anulado).toBe(false);
    expect((await promoDe(e.f, id)).usosUsados).toBe(0);
  });

  it("cerrar la mesa sigue funcionando: anula solo lo pendiente (el ítem por la libre) y la libre queda cobrada", async () => {
    const { e, cobro, incluido } = await conLibre();
    const sesion = await e.f.t.run(async (ctx) => (await ctx.db.query("tableSessions").collect())[0]);
    await e.f.as("mozo").mutation(api.cerrar, { sessionId: sesion._id, motivo: "Se fueron" });
    const filas = await todasLasItems(e.f);
    expect(filas.find((i) => i._id === incluido._id)!.anulado).toBe(true);
    expect(filas.find((i) => i._id === cobro._id)!.anulado).toBe(false);
  });
});

describe("S4: solo el mozo carga la libre (los demás caminos de alta rechazan los args)", () => {
  const filasTotales = (f: Fixture) => f.t.run(async (ctx) => ({ orders: await ctx.db.query("orders").collect(), items: await ctx.db.query("orderItems").collect() }));
  async function rechazaArgs(f: Fixture, call: () => Promise<unknown>, campo: string) {
    const antes = await filasTotales(f);
    await expect(call()).rejects.toThrow(campo);
    expect(await filasTotales(f)).toEqual(antes);
  }

  it("orders:crear rechaza `libres` y `porLaLibre`", async () => {
    const e = await escena();
    const id = await libre(e);
    await cargarLibre(e, id, 1);
    const crear = mut("orders:crear");
    await rechazaArgs(e.f, () => e.f.as("mozo").mutation(crear, { canal: "mesa", items: [flan(e.c)], libres: [{ promoId: id, cantidad: 1 }] }), "libres");
    await rechazaArgs(e.f, () => e.f.as("mozo").mutation(crear, { canal: "mesa", items: [{ ...flan(e.c), porLaLibre: true }] }), "porLaLibre");
  });

  it("takeaway:confirmar (público) rechaza `libres` y `porLaLibre`", async () => {
    const e = await escena();
    const id = await libre(e);
    await e.f.as("dueno").mutation(mut("takeaway:guardarConfiguracion"), { horario: [{ dia: 4, desde: "20:00", hasta: "00:30" }], preparacionMinutos: 20, anticipacionMinutos: 20 });
    const confirmar = mut("takeaway:confirmar");
    const base = { nombre: "Ana Pérez", telefono: "11 1234-5678", retiro: { tipo: "lo_antes_posible" } };
    await rechazaArgs(e.f, () => e.f.t.mutation(confirmar, { ...base, items: [flan(e.c)], libres: [{ promoId: id, cantidad: 1 }] }), "libres");
    await rechazaArgs(e.f, () => e.f.t.mutation(confirmar, { ...base, items: [{ ...flan(e.c), porLaLibre: true }] }), "porLaLibre");
  });
  // viandas:pedir has no item input (it takes a plato, a quantity and a phone), so there is nothing to reject there.
});

describe("L3b: el pedido de una comanda de solo libre queda consistente con sus ítems", () => {
  const estadoDe = (f: Fixture, id: Id<"orders">) => f.t.run(async (ctx) => (await ctx.db.get(id))!.estado);

  it("comanda de solo libre: el pedido nace `entregado` (no hay nada que preparar)", async () => {
    const e = await escena();
    const id = await libre(e);
    expect(await estadoDe(e.f, await cargarLibre(e, id, 2))).toBe("entregado");
  });

  it("comanda mixta (libre + ítems de cocina): sigue `pendiente`, también con un ítem por la libre", async () => {
    const e = await escena();
    const id = await libre(e);
    expect(await estadoDe(e.f, (await send(e, [flan(e.c)], [{ promoId: id, cantidad: 1 }])).id)).toBe("pendiente");
    expect(await estadoDe(e.f, (await send(e, [porLaLibre(e)])).id)).toBe("pendiente");
  });

  it("agregarItems de libre a un pedido con ítems de cocina vivos no lo mueve", async () => {
    const e = await escena();
    const id = await libre(e);
    const o = (await send(e, [flan(e.c)], [{ promoId: id, cantidad: 1 }])).id;
    await e.f.as("mozo").mutation(api.agregarItems, { orderId: o, items: [], libres: [{ promoId: id, cantidad: 1 }] });
    expect(await estadoDe(e.f, o)).toBe("pendiente");
  });
});

describe("T3 (S2-S4): lo que la UI necesita sale de las consultas existentes", () => {
  type ItemVista = { nombre: string; libre: { nombre: string; rol: string } | null };
  type Libre = { promoId: Id<"promos">; nombre: string; valor: number; alcance: string; productIds?: Id<"products">[]; categoryIds?: Id<"categories">[] };
  const mesaVista = (e: E) => e.f.as("mozo").query(qry<{ items: ItemVista[]; libres: Libre[] } | null>("comandas:mesa"), { mesaId: String(e.mesa3) });
  const cola = (e: E) =>
    e.f.as("cocina").query(qry<{ pedidos: { items: { nombre: string; libre: { nombre: string; rol: string } | null }[] }[] }>("cocina:cola"), {});
  const obtener = (e: E, orderId: Id<"orders">, quien: "mozo" | "cocina" = "mozo") =>
    e.f.as(quien).query(qry<{ items: ItemVista[] }>("orders:obtener"), { orderId });

  it("comandas:mesa lista las libres activas ahora con precio por persona y lo que cubren", async () => {
    const e = await escena();
    const id = await libre(e);
    expect((await mesaVista(e))!.libres).toEqual([{ promoId: id, nombre: "Pizza libre", valor: POR_PERSONA, alcance: "producto", productIds: [e.c.flan, e.c.milanesa] }]);
  });

  it("no lista la libre pausada, fuera de horario, vencida ni borrada, ni promos de otro tipo", async () => {
    const e = await escena();
    const id = await libre(e);
    await descuentoFlan(e);
    await e.f.as("dueno").mutation(api.estadoPromo, { promoId: id, estado: "pausada" });
    expect((await mesaVista(e))!.libres).toEqual([]);
    await e.f.as("dueno").mutation(api.estadoPromo, { promoId: id, estado: "activa" });
    expect((await mesaVista(e))!.libres).toHaveLength(1);
    vi.setSystemTime(ar("2026-11-19T23:30"));
    expect((await mesaVista(e))!.libres).toEqual([]);
  });

  it("los ítems de comandas:mesa llevan libre {nombre, rol} o null", async () => {
    const e = await escena();
    const id = await libre(e);
    await send(e, [flan(e.c), porLaLibre(e, 1, e.c.milanesa)], [{ promoId: id, cantidad: 2 }]);
    const items = (await mesaVista(e))!.items;
    expect(items.map((i) => [i.nombre, i.libre])).toEqual([
      ["Flan", null],
      ["Milanesa", { nombre: "Pizza libre", rol: "porLaLibre" }],
      ["Pizza libre", { nombre: "Pizza libre", rol: "cobro" }],
    ]);
  });

  it("orders:obtener lleva libre en los ítems, también para quien no ve montos", async () => {
    const e = await escena();
    const id = await libre(e);
    const { id: o } = await send(e, [porLaLibre(e)], [{ promoId: id, cantidad: 2 }]);
    for (const quien of ["mozo", "cocina"] as const) {
      expect((await obtener(e, o, quien)).items.map((i) => [i.nombre, i.libre?.rol ?? null])).toEqual([
        ["Flan", "porLaLibre"],
        ["Pizza libre", "cobro"],
      ]);
    }
  });

  it("la cola de cocina marca el ítem por la libre y no muestra el ítem de la libre (nada que preparar)", async () => {
    const e = await escena();
    const id = await libre(e);
    await send(e, [flan(e.c), porLaLibre(e, 1, e.c.milanesa)], [{ promoId: id, cantidad: 2 }]);
    const items = (await cola(e)).pedidos.flatMap((p) => p.items);
    expect(items.map((i) => [i.nombre, i.libre])).toEqual([
      ["Flan", null],
      ["Milanesa", { nombre: "Pizza libre", rol: "porLaLibre" }],
    ]);
  });

  it("la cuenta (mozo y comensal) trae libre en el ítem de la libre y en el por la libre, y nada en los demás", async () => {
    const e = await escena();
    const id = await libre(e);
    await send(e, [flan(e.c), porLaLibre(e, 1, e.c.milanesa)], [{ promoId: id, cantidad: 2 }]);
    const b = (await cuenta(e.f, e.mesa3)) as unknown as { items: { nombre: string; promoLibre?: { nombre: string; rol: string } }[] };
    expect(b.items.map((i) => [i.nombre, i.promoLibre ?? null])).toEqual([
      ["Flan", null],
      ["Milanesa", { nombre: "Pizza libre", rol: "porLaLibre" }],
      ["Pizza libre", { nombre: "Pizza libre", rol: "cobro" }],
    ]);
  });

  it("PRESERVE: sin libre, comandas:mesa devuelve libres vacío e ítems con libre null", async () => {
    const e = await escena();
    await send(e, [flan(e.c)]);
    const v = (await mesaVista(e))!;
    expect(v.libres).toEqual([]);
    expect(v.items.map((i) => i.libre)).toEqual([null]);
  });
});
