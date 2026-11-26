// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { api as d, base, flan as flanItem, milanesa, salon as salonBase } from "./_test/descuentos.helper";
import { expectError, type Fixture } from "./_test/access.fixture";

/**
 * pago-por-items T2 (S5-S10, ADR-011): paying a part of the table by person or by items and fractions, on top of
 * the session-level mesa payments (ADR-010), with item-level reservations. Every call goes through the public API.
 *
 * Table: Pizza $ 9.000 (milanesa jugosa + queso), Agua $ 1.500, Flan $ 3.000 = $ 13.500 (1.350.000 cents).
 */

type Args = Record<string, unknown>;
const mut = <R = unknown>(name: string) => makeFunctionReference<"mutation", Args, R>(name);
const qry = <R = unknown>(name: string) => makeFunctionReference<"query", Args, R>(name);

type Linea = { itemId: Id<"orderItems">; numerador: number; denominador: number; monto: number };
type Cotizado = { monto: number; propina: number; total: number; disponible: number; items: Linea[]; recortado: boolean };
type Inicio = { ok: true; pagoId: Id<"payments">; monto: number; propina: number; total: number } | { ok: false; motivo: "saldo_cambio"; monto: number; mensaje: string };
type Cobro = { pagoId: Id<"payments">; monto: number; propina: number; total: number };
type ItemBill = {
  anulado: boolean;
  itemId?: Id<"orderItems">;
  subtotal?: number;
  pagado?: boolean;
  enProceso?: boolean;
  falta?: number;
  libre?: { numerador: number; denominador: number };
};
type PersonaBill = { id: Id<"sessionPersons">; nombre: string; subtotal: number; falta: number; items: { itemId: Id<"orderItems">; monto: number; pagado: boolean; enProceso: boolean; falta: number }[] };
type Cuenta = { items: ItemBill[]; consumo: number; descuentos: number; pagado: number; enProceso: number; saldo: number; porPersona?: { personas: PersonaBill[]; sinAsignar: unknown[] } };
type Estado = { saldo: number; disponible: number; reservado: number; enProceso: number };

const api = {
  ...d,
  crearPersona: mut<{ id: Id<"sessionPersons"> }>("personas:crear"),
  asignar: mut("personas:asignar"),
  asignarComensal: mut("personas:asignarComensal"),
  solicitar: mut<{ ok: true; token: string }>("mesas:solicitar"),
  aceptar: mut("mesas:aceptar"),
  cotizar: qry<Cotizado>("pagosMesa:cotizar"),
  estado: qry<Estado>("pagosMesa:estado"),
  pagar: mut<Inicio>("pagosMesa:pagar"),
  pedirPago: mut<Inicio>("pagosMesa:pedirPago"),
  confirmar: mut<{ yaCobrado: boolean }>("pagosMesa:confirmarPedido"),
  cancelarMio: mut("pagosMesa:cancelarMiPedido"),
  cobrarManual: mut<Cobro>("pagosMesa:cobrarManual"),
  anularCobro: mut("pagosMesa:anular"),
  dividir: mut("pagosMesa:dividir"),
  cuentaDiner: qry<Cuenta>("mesas:cuenta"),
};

const MSG = {
  vacio: "Elegí al menos un ítem.",
  fraccion: "La fracción tiene que ser un ítem entero o de 1/2 a 1/10.",
  repetido: "Cada ítem puede aparecer una sola vez en la selección.",
  ajeno: "Ese ítem no es de esta mesa.",
  bonificado: "Ese ítem está bonificado: no se paga.",
  tomados: "Alguien más ya eligió o pagó algunos de esos ítems. Sacalos de la selección y volvé a probar.",
  sinPersona: "Elegí a quién le querés pagar.",
  persona: "Esa persona no es de esta mesa.",
  nadaPendiente: "Esa persona no tiene nada pendiente de pago.",
  sinSaldo: "La mesa no tiene saldo disponible para pagar.",
  asignarPagado: "Ese ítem ya está pagado, total o parcialmente: no se puede cambiar a quién se le asigna.",
  asignarEnPago: "Ese ítem tiene un pago en curso: no se puede cambiar a quién se le asigna.",
  cierre: "La mesa tiene un pago en curso: esperá a que se resuelva antes de cerrarla.",
  descuento: "La mesa tiene un pago en curso: esperá a que se resuelva antes de modificar descuentos.",
  sinSesion: "La mesa no está abierta.",
} as const;

const AHORA = Date.parse("2026-11-19T21:02:00-03:00");
const ESTADOS_MP = {
  approved: { status: "processed", statusDetail: "accredited" },
  rejected: { status: "failed", statusDetail: "rejected_by_bank" },
} as const;
const mp = (id: string, estado: keyof typeof ESTADOS_MP, monto: number, ref: string | null | undefined) => ({
  id,
  ...ESTADOS_MP[estado],
  monto,
  moneda: "ARS",
  externalReference: ref ?? null,
  transaccionId: `PAY${id}`,
});
const ordenApi = (id: string, status: string, detail: string | null, monto: number, ref: string | null | undefined) => ({
  id,
  status,
  status_detail: detail ?? undefined,
  total_amount: (monto / 100).toFixed(2),
  currency: "ARS",
  external_reference: ref ?? undefined,
  transactions: { payments: [{ id: `PAY${id}`, amount: (monto / 100).toFixed(2), status }] },
});
let consulta: (id: string) => Record<string, unknown>;
let ordenes = 0;
function stubMp() {
  ordenes = 0;
  consulta = (id) => ordenApi(id, "created", null, 0, undefined);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      if ((init.method ?? "GET") === "POST") {
        const id = `ORD${++ordenes}`;
        return Response.json({ id, checkout_url: `https://mp.test/checkout/${id}` });
      }
      return Response.json(consulta(url.split("/").pop()!));
    }),
  );
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(AHORA);
  vi.stubEnv("MP_ACCESS_TOKEN", "TEST-token");
  vi.stubEnv("SITE_URL", "https://bar.test/");
  stubMp();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

type Diner = { qrId: string; token: string };
async function unirse(f: Fixture, qrId: string, dispositivo: string): Promise<Diner> {
  const { token } = await f.t.mutation(api.solicitar, { qrId, dispositivo });
  const acceso = await f.t.run(async (ctx) => (await ctx.db.query("tableAccesses").collect()).find((a) => a.dispositivo === dispositivo));
  await f.as("mozo").mutation(api.aceptar, { accesoId: acceso!._id });
  return { qrId, token };
}

let n = 0;
const clave = () => `pitem-${String(++n).padStart(8, "0")}-abcdefgh`;

/** Pizza 9.000 · Agua 1.500 · Flan 3.000, three diners-to-be (no people yet), one diner access. */
async function mesa() {
  const s = await salonBase();
  const qr = await s.f.t.run(async (ctx) => (await ctx.db.get(s.mesa3))!.qrId);
  const { id: orden } = await s.f.as("mozo").mutation(api.enviar, {
    mesaId: s.mesa3,
    clave: clave(),
    items: [{ ...milanesa(s.c), cantidad: 1 }, { productId: s.c.agua, opciones: [], cantidad: 1 }, flanItem(s.c)],
  });
  await s.f.t.run((ctx) => ctx.db.insert("pushSubscriptions", { userId: s.f.users.dueno, endpoint: "https://fcm.googleapis.com/fcm/send/1", p256dh: "k", auth: "a", creadoEn: 0 }));
  const ana = await unirse(s.f, qr, "dispositivo-a-0001");
  const items = await s.f.t.run(async (ctx) => (await ctx.db.query("orderItems").collect()).filter((i) => i.orderId === orden));
  return { ...s, qr, orden, ana, pizza: items[0]._id, agua: items[1]._id, flan: items[2]._id };
}
type S = Awaited<ReturnType<typeof mesa>>;

const persona = async (s: S, nombre: string) => (await s.f.as("mozo").mutation(api.crearPersona, { mesaId: s.mesa3, nombre })).id;
const asignar = (s: S, itemId: Id<"orderItems">, personaIds: Id<"sessionPersons">[]) => s.f.as("mozo").mutation(api.asignar, { mesaId: s.mesa3, itemId, personaIds });
const cuenta = async (s: S) => (await s.f.as("mozo").query(api.cuentaMozo, { mesaId: s.mesa3 })) as unknown as Cuenta;
const itemBill = async (s: S, id: Id<"orderItems">) => (await cuenta(s)).items.find((i) => i.itemId === id)!;
const identidad = (b: Cuenta) => expect(b.consumo - b.descuentos).toBe(b.pagado + b.enProceso + b.saldo);
const frac = (itemId: Id<"orderItems">, numerador: number, denominador: number) => ({ itemId, numerador, denominador });
const entero = (itemId: Id<"orderItems">) => frac(itemId, 1, 1);

const cotizar = (s: S, a: Args, who: Diner = s.ana) => s.f.t.query(api.cotizar, { ...who, forma: "items", ...a });
const manual = (s: S, a: Args, medio = "efectivo") => s.f.as("mozo").mutation(api.cobrarManual, { mesaId: s.mesa3, medio, clave: clave(), forma: "items", ...a });
const pagarMp = (s: S, a: Args, who: Diner = s.ana) => s.f.t.mutation(api.pagar, { ...who, clave: clave(), forma: "items", ...a });
const pedir = (s: S, a: Args, who: Diner = s.ana) => s.f.t.mutation(api.pedirPago, { ...who, clave: clave(), medio: "efectivo", forma: "items", ...a });
const ok = (r: Inicio) => {
  if (!r.ok) throw new Error(r.mensaje);
  return r;
};

const pagosDe = (f: Fixture) => f.t.run((ctx) => ctx.db.query("payments").collect());
const pagoDe = (f: Fixture, id: Id<"payments">) => f.t.run((ctx) => ctx.db.get(id));
const holdsDe = (f: Fixture) => f.t.run((ctx) => ctx.db.query("balanceHolds").collect());
const coberturas = (f: Fixture) => f.t.run((ctx) => ctx.db.query("itemCoverage").collect());
const persistido = (f: Fixture) =>
  f.t.run(async (ctx) => ({
    holds: await ctx.db.query("balanceHolds").collect(),
    pagos: await ctx.db.query("payments").collect(),
    coberturas: await ctx.db.query("itemCoverage").collect(),
    sesiones: await ctx.db.query("tableSessions").collect(),
    llamados: await ctx.db.query("waiterCalls").collect(),
    audit: await ctx.db.query("auditLog").collect(),
    avisos: await ctx.db.query("notificationDeliveries").collect(),
  }));
type Detalle = { code: string; message?: string; itemIds?: string[] };
async function rechazado(f: Fixture, call: () => Promise<unknown>, code: string, message?: string): Promise<Detalle> {
  const antes = await persistido(f);
  const e = await call().then(
    () => null,
    (x: { data?: Detalle }) => x,
  );
  expect(e, "the call must be rejected").not.toBeNull();
  expect((e as { data: Detalle }).data).toMatchObject(message === undefined ? { code } : { code, message });
  expect(await persistido(f)).toEqual(antes);
  return (e as { data: Detalle }).data;
}

const crearOrden = (f: Fixture, recordId: Id<"payments">) => f.t.action(internal.pagosOnline.crearOrden, { recordId });
const vencer = (f: Fixture, recordId: Id<"payments">) => f.t.action(internal.pagosOnline.vencer, { recordId });
async function notificar(f: Fixture, pago: ReturnType<typeof mp>) {
  const eventId = await f.t.run((ctx) =>
    ctx.db.insert("webhookEvents", { proveedor: "mercadopago", tipo: "order", recursoId: pago.id, firmaValida: true, payload: "{}", estado: "recibido", intentos: 0, recibidoEn: 1 }),
  );
  await f.t.mutation(internal.pagosProceso.aplicar, { eventId, pago });
}
const resultado = (f: Fixture, p: Doc<"payments">, estado: keyof typeof ESTADOS_MP) => notificar(f, mp(p.mpOrderId!, estado, p.monto + (p.propina ?? 0), p.externalReference));
/** Starts an MP payment by items and creates its order (pending). */
async function iniciarMp(s: S, a: Args, who: Diner = s.ana) {
  const r = ok(await pagarMp(s, a, who));
  await crearOrden(s.f, r.pagoId);
  return { ...r, row: (await pagoDe(s.f, r.pagoId))! };
}
const estadosCobertura = async (f: Fixture) => (await coberturas(f)).map((c) => c.estado);

describe("S5 R2: the quote of an items selection (nothing is written)", () => {
  it("pizza $ 9.000 in 4 → $ 2.250 the quarter, with the lines the server computed", async () => {
    const s = await mesa();
    const antes = await persistido(s.f);
    const q = await cotizar(s, { seleccion: [frac(s.pizza, 1, 4)] });
    expect(q).toMatchObject({ monto: 225000, propina: 0, total: 225000, disponible: 1350000, recortado: false });
    expect(q.items).toEqual([{ itemId: s.pizza, numerador: 1, denominador: 4, monto: 225000 }]);
    expect(await persistido(s.f)).toEqual(antes);
  });

  it("a whole item, several items and the tip kept apart", async () => {
    const s = await mesa();
    const q = await cotizar(s, { seleccion: [entero(s.agua), frac(s.flan, 2, 3)], propina: 20000 });
    expect(q).toMatchObject({ monto: 150000 + 200000, propina: 20000, total: 370000 });
    expect(q.items.map((l) => l.monto)).toEqual([150000, 200000]);
  });

  it("15 % off: the quarters of an item add up to its net, cent by cent (allocate, ties to the first)", async () => {
    const s = await mesa();
    // Agua 1.500 with 15 % off → net $ 1.275,00 = 127.500 cents; in 8 → 15.937,5 → four of 15.938 and four of 15.937.
    await s.f.as("mozo").mutation(api.aplicar, base(s.mesa3, s.f.users.dueno, { alcance: "item", itemId: s.agua, tipo: "porcentaje", valor: 15 }));
    const pagos: number[] = [];
    for (let i = 0; i < 8; i++) pagos.push((await manual(s, { seleccion: [frac(s.agua, 1, 8)] })).monto);
    expect(pagos).toEqual([15938, 15938, 15938, 15938, 15937, 15937, 15937, 15937]);
    expect(pagos.reduce((a, b) => a + b, 0)).toBe(127500);
    const it = await itemBill(s, s.agua);
    expect(it).toMatchObject({ pagado: true, enProceso: false, falta: 0, libre: { numerador: 0, denominador: 1 } });
    identidad(await cuenta(s));
  });

  it("mixed denominators: 1/2 + 1/3 + 1/6 completes the item and the last pays exactly what is left", async () => {
    const s = await mesa();
    const a = await manual(s, { seleccion: [frac(s.pizza, 1, 2)] });
    const b = await manual(s, { seleccion: [frac(s.pizza, 1, 3)] });
    expect([a.monto, b.monto]).toEqual([450000, 300000]);
    expect(await itemBill(s, s.pizza)).toMatchObject({ pagado: false, falta: 150000, libre: { numerador: 1, denominador: 6 } });
    const c = await manual(s, { seleccion: [frac(s.pizza, 1, 6)] });
    expect(c.monto).toBe(150000);
    expect(a.monto + b.monto + c.monto).toBe(900000);
    expect(await itemBill(s, s.pizza)).toMatchObject({ pagado: true, falta: 0 });
    identidad(await cuenta(s));
  });

  it("odd mixes: 1/7 then 1/9 stay within a cent of the exact share and leave 47/63 of the item free", async () => {
    const s = await mesa();
    const a = await manual(s, { seleccion: [frac(s.flan, 1, 7)] });
    const b = await manual(s, { seleccion: [frac(s.flan, 1, 9)] });
    // allocate(300.000, 7) gives the first seventh the extra cent: 42.858; 16/63 of 300.000 is 76.190,47.
    expect(a.monto).toBe(42858);
    expect(Math.abs(a.monto + b.monto - 76190.47)).toBeLessThan(2);
    expect(await itemBill(s, s.flan)).toMatchObject({ pagado: false, falta: 300000 - a.monto - b.monto, libre: { numerador: 47, denominador: 63 } });
    identidad(await cuenta(s));
  });
});

describe("S5 S8: validation of the selection", () => {
  it.each([
    ["denominator 11", 1, 11],
    ["denominator 0", 1, 0],
    ["numerator 0", 0, 2],
    ["numerator above the denominator", 3, 2],
    ["whole item as 2/1", 2, 1],
    ["fractional numerator", 0.5, 2],
  ])("%s → INVALID_INPUT and nothing is stored", async (_n, numerador, denominador) => {
    const s = await mesa();
    const seleccion = [frac(s.pizza, numerador, denominador)];
    await rechazado(s.f, () => cotizar(s, { seleccion }), "INVALID_INPUT", MSG.fraccion);
    await rechazado(s.f, () => pagarMp(s, { seleccion }), "INVALID_INPUT", MSG.fraccion);
    await rechazado(s.f, () => manual(s, { seleccion }), "INVALID_INPUT", MSG.fraccion);
  });

  it("a missing or empty selection is rejected; the same item twice is rejected", async () => {
    const s = await mesa();
    await rechazado(s.f, () => cotizar(s, {}), "INVALID_INPUT", MSG.vacio);
    await rechazado(s.f, () => manual(s, { seleccion: [] }), "INVALID_INPUT", MSG.vacio);
    await rechazado(s.f, () => manual(s, { seleccion: [frac(s.pizza, 1, 2), frac(s.pizza, 1, 3)] }), "INVALID_INPUT", MSG.repetido);
  });

  it("an item of another table is not selectable and says nothing about it", async () => {
    const s = await mesa();
    const otra = await s.f.as("dueno").mutation(api.crearMesas, { numeros: [9] });
    const { sessionId } = await s.f.as("mozo").mutation(api.abrir, { mesaId: otra.ids[0], comensales: 2 });
    const { id } = await s.f.as("mozo").mutation(api.enviar, { mesaId: otra.ids[0], clave: clave(), items: [flanItem(s.c)] });
    const ajeno = (await s.f.t.run(async (ctx) => (await ctx.db.query("orderItems").collect()).filter((i) => i.orderId === id)))[0]._id;
    expect(sessionId).toBeTruthy();
    await rechazado(s.f, () => manual(s, { seleccion: [entero(ajeno)] }), "INVALID_INPUT", MSG.ajeno);
    await rechazado(s.f, () => pagarMp(s, { seleccion: [entero(ajeno)] }), "INVALID_INPUT", MSG.ajeno);
  });

  it("S8: a bonificado item (net 0) cannot be selected; the rest of the table can", async () => {
    const s = await mesa();
    await s.f.as("mozo").mutation(api.aplicar, base(s.mesa3, s.f.users.dueno, { alcance: "item", itemId: s.agua, tipo: "porcentaje", valor: 100 }));
    expect(await itemBill(s, s.agua)).toMatchObject({ subtotal: 150000, pagado: false, falta: 0, libre: { numerador: 0, denominador: 1 } });
    await rechazado(s.f, () => manual(s, { seleccion: [entero(s.agua)] }), "INVALID_INPUT", MSG.bonificado);
    await rechazado(s.f, () => cotizar(s, { seleccion: [entero(s.flan), entero(s.agua)] }), "INVALID_INPUT", MSG.bonificado);
    expect((await manual(s, { seleccion: [entero(s.flan)] })).monto).toBe(300000);
  });

  it("a voided item is gone from the selection (CONFLICT lists it so the UI removes it)", async () => {
    const s = await mesa();
    await s.f.as("encargado").mutation(api.anularItem, { itemId: s.flan, motivo: "error" });
    const e = await rechazado(s.f, () => manual(s, { seleccion: [entero(s.flan), entero(s.agua)] }), "CONFLICT", MSG.tomados);
    expect(e.itemIds).toEqual([s.flan]);
  });
});

describe("S6 R1 R3: reservations, over-selection and the race", () => {
  it("two payments selecting the same item: the second fails with CONFLICT listing the taken id; nothing changes", async () => {
    const s = await mesa();
    const beto = await unirse(s.f, s.qr, "dispositivo-b-0002");
    const a = await iniciarMp(s, { seleccion: [entero(s.pizza), entero(s.agua)] });
    expect(a.monto).toBe(1050000);
    const e = await rechazado(s.f, () => pagarMp(s, { seleccion: [entero(s.flan), entero(s.pizza)] }, beto), "CONFLICT", MSG.tomados);
    expect(e.itemIds).toEqual([s.pizza]);
    await rechazado(s.f, () => pedir(s, { seleccion: [entero(s.agua)] }, beto), "CONFLICT", MSG.tomados);
    await rechazado(s.f, () => manual(s, { seleccion: [frac(s.pizza, 1, 2)] }), "CONFLICT", MSG.tomados);
    expect(await holdsDe(s.f)).toHaveLength(1);
    expect(await coberturas(s.f)).toHaveLength(2);
    // The loser takes what is left: the flan.
    const b = ok(await pagarMp(s, { seleccion: [entero(s.flan)] }, beto));
    expect(b.monto).toBe(300000);
    identidad(await cuenta(s));
  });

  it("R1: reserved + paid fractions never exceed 1 (3/4 reserved, then 1/2 is rejected and 1/4 completes it)", async () => {
    const s = await mesa();
    await iniciarMp(s, { seleccion: [frac(s.pizza, 3, 4)] });
    expect(await itemBill(s, s.pizza)).toMatchObject({ pagado: false, enProceso: true, falta: 225000, libre: { numerador: 1, denominador: 4 } });
    const e = await rechazado(s.f, () => manual(s, { seleccion: [frac(s.pizza, 1, 2)] }), "CONFLICT", MSG.tomados);
    expect(e.itemIds).toEqual([s.pizza]);
    const r = await manual(s, { seleccion: [frac(s.pizza, 1, 4)] });
    expect(r.monto).toBe(225000);
    await rechazado(s.f, () => manual(s, { seleccion: [frac(s.pizza, 1, 10)] }), "CONFLICT", MSG.tomados);
    expect(await itemBill(s, s.pizza)).toMatchObject({ pagado: false, enProceso: true, falta: 0, libre: { numerador: 0, denominador: 1 } });
  });

  it("the reserved amount is taken off the saldo at once and is counted as en proceso, once", async () => {
    const s = await mesa();
    await iniciarMp(s, { seleccion: [frac(s.pizza, 1, 2)], propina: 10000 });
    expect(await s.f.t.query(api.estado, s.ana)).toMatchObject({ saldo: 900000, disponible: 900000, reservado: 450000, enProceso: 450000 });
    const b = await cuenta(s);
    expect(b).toMatchObject({ pagado: 0, enProceso: 450000, saldo: 900000 });
    identidad(b);
  });
});

describe("S5 R2: pay by person (their shares, with their part of the unassigned items)", () => {
  async function conPersonas() {
    const s = await mesa();
    const ana = await persona(s, "Ana");
    const beto = await persona(s, "Beto");
    const carla = await persona(s, "Carla");
    await asignar(s, s.pizza, [ana, beto]);
    await asignar(s, s.agua, [carla]);
    // The flan is unassigned: split among the 3 people (1.000 each).
    return { ...s, pAna: ana, pBeto: beto, pCarla: carla };
  }

  it("the bill shows each person's remaining amount (falta) and the quote is exactly it", async () => {
    const s = await conPersonas();
    const b = await cuenta(s);
    expect(b.porPersona!.personas.map((p) => [p.nombre, p.subtotal, p.falta])).toEqual([["Ana", 550000, 550000], ["Beto", 550000, 550000], ["Carla", 250000, 250000]]);
    const q = await s.f.t.query(api.cotizar, { ...s.ana, forma: "persona", personaId: s.pAna });
    expect(q).toMatchObject({ monto: 550000, total: 550000 });
    expect(q.items).toEqual([
      { itemId: s.pizza, numerador: 1, denominador: 2, monto: 450000 },
      { itemId: s.flan, numerador: 1, denominador: 3, monto: 100000 },
    ]);
  });

  it("Ana pays her part (waiter, efectivo): her falta is 0, the others' do not change, the shared pizza is half covered", async () => {
    const s = await conPersonas();
    const r = await s.f.as("mozo").mutation(api.cobrarManual, { mesaId: s.mesa3, medio: "efectivo", clave: clave(), forma: "persona", personaId: s.pAna });
    expect(r.monto).toBe(550000);
    const b = await cuenta(s);
    expect(b.porPersona!.personas.map((p) => p.falta)).toEqual([0, 550000, 250000]);
    expect(await itemBill(s, s.pizza)).toMatchObject({ pagado: false, enProceso: false, falta: 450000 });
    expect(b).toMatchObject({ pagado: 550000, saldo: 800000 });
    identidad(b);
    // Nothing left for her.
    const e = await rechazado(s.f, () => s.f.as("mozo").mutation(api.cobrarManual, { mesaId: s.mesa3, medio: "efectivo", clave: clave(), forma: "persona", personaId: s.pAna }), "CONFLICT", MSG.nadaPendiente);
    expect(e.itemIds).toEqual([s.pizza, s.flan]);
  });

  it("everybody pays by person: the last completes each shared item and the table ends paid exactly", async () => {
    const s = await conPersonas();
    const pagar = (personaId: Id<"sessionPersons">) => s.f.as("mozo").mutation(api.cobrarManual, { mesaId: s.mesa3, medio: "tarjeta", clave: clave(), forma: "persona", personaId });
    const a = await pagar(s.pAna);
    const b = await pagar(s.pBeto);
    const c = await pagar(s.pCarla);
    expect([a.monto, b.monto, c.monto]).toEqual([550000, 550000, 250000]);
    const bill = await cuenta(s);
    expect(bill).toMatchObject({ pagado: 1350000, saldo: 0, enProceso: 0 });
    expect(bill.items.every((i) => i.pagado)).toBe(true);
    expect(bill.porPersona!.personas.map((p) => p.falta)).toEqual([0, 0, 0]);
    identidad(bill);
  });

  it("a person that is not of the table is INVALID_INPUT; without personaId it asks for one", async () => {
    const s = await conPersonas();
    const otra = await s.f.as("dueno").mutation(api.crearMesas, { numeros: [9] });
    await s.f.as("mozo").mutation(api.abrir, { mesaId: otra.ids[0], comensales: 2 });
    const ajena = (await s.f.as("mozo").mutation(api.crearPersona, { mesaId: otra.ids[0], nombre: "Zoe" })).id;
    await rechazado(s.f, () => s.f.t.query(api.cotizar, { ...s.ana, forma: "persona", personaId: ajena }), "INVALID_INPUT", MSG.persona);
    await rechazado(s.f, () => s.f.t.mutation(api.pagar, { ...s.ana, clave: clave(), forma: "persona", personaId: ajena }), "INVALID_INPUT", MSG.persona);
    await rechazado(s.f, () => s.f.t.query(api.cotizar, { ...s.ana, forma: "persona" }), "INVALID_INPUT", MSG.sinPersona);
  });

  it("two payments for the same person at once: the second is a CONFLICT (their items are reserved)", async () => {
    const s = await conPersonas();
    const beto = await unirse(s.f, s.qr, "dispositivo-b-0002");
    ok(await s.f.t.mutation(api.pagar, { ...s.ana, clave: clave(), forma: "persona", personaId: s.pBeto }));
    const e = await rechazado(s.f, () => s.f.t.mutation(api.pedirPago, { ...beto, clave: clave(), medio: "efectivo", forma: "persona", personaId: s.pBeto }), "CONFLICT", MSG.nadaPendiente);
    expect(e.itemIds).toEqual([s.pizza, s.flan]);
  });
});

describe("S7 R4: the saldo manda (mixing the forms)", () => {
  it("monto then items: the last pays the saldo, not the sum of its items; the table ends paid with no overpay", async () => {
    const s = await mesa();
    await s.f.as("mozo").mutation(api.cobrarManual, { mesaId: s.mesa3, medio: "efectivo", clave: clave(), forma: "monto", monto: 600000 });
    const q = await cotizar(s, { seleccion: [entero(s.pizza), entero(s.agua)] });
    expect(q).toMatchObject({ monto: 750000, disponible: 750000, recortado: true });
    // The pizza does not fit in what is left; the agua does and is covered at item level.
    expect(q.items).toEqual([{ itemId: s.agua, numerador: 1, denominador: 1, monto: 150000 }]);
    const r = await manual(s, { seleccion: [entero(s.pizza), entero(s.agua)] });
    expect(r.monto).toBe(750000);
    const b = await cuenta(s);
    expect(b).toMatchObject({ consumo: 1350000, pagado: 1350000, enProceso: 0, saldo: 0 });
    expect(b.items.every((i) => i.pagado)).toBe(true);
    identidad(b);
    await rechazado(s.f, () => manual(s, { seleccion: [entero(s.flan)] }), "CONFLICT");
  });

  it("items that fit entirely: no cut (monto = selection) and the rest stays to pay", async () => {
    const s = await mesa();
    await s.f.as("mozo").mutation(api.cobrarManual, { mesaId: s.mesa3, medio: "efectivo", clave: clave(), forma: "monto", monto: 600000 });
    const q = await cotizar(s, { seleccion: [entero(s.agua)] });
    expect(q).toMatchObject({ monto: 150000, recortado: false });
    await manual(s, { seleccion: [entero(s.agua)] });
    expect(await s.f.t.query(api.estado, s.ana)).toMatchObject({ saldo: 600000 });
    identidad(await cuenta(s));
  });

  it("items then todo: todo pays what is left, never more (R9)", async () => {
    const s = await mesa();
    await manual(s, { seleccion: [entero(s.agua)] });
    const r = await s.f.as("mozo").mutation(api.cobrarManual, { mesaId: s.mesa3, medio: "efectivo", clave: clave(), forma: "todo" });
    expect(r.monto).toBe(1200000);
    const b = await cuenta(s);
    expect(b).toMatchObject({ pagado: 1350000, saldo: 0 });
    identidad(b);
    await rechazado(s.f, () => manual(s, { seleccion: [entero(s.flan)] }), "CONFLICT");
  });

  it("an item payment cannot overpay: with a hold taking all the saldo, the next items payment has nothing available", async () => {
    const s = await mesa();
    await s.f.as("mozo").mutation(api.cobrarManual, { mesaId: s.mesa3, medio: "efectivo", clave: clave(), forma: "monto", monto: 1200000 });
    const beto = await unirse(s.f, s.qr, "dispositivo-b-0002");
    ok(await pagarMp(s, { seleccion: [entero(s.pizza), entero(s.flan)] }));
    // Reserved the last 150.000 (pizza and flan do not fit: only the saldo is charged).
    expect((await holdsDe(s.f)).filter((h) => h.estado === "activa").map((h) => h.monto)).toEqual([150000]);
    await rechazado(s.f, () => pagarMp(s, { seleccion: [entero(s.agua)] }, beto), "CONFLICT", MSG.sinSaldo);
    identidad(await cuenta(s));
  });

  it("equal parts after an item payment: each part is allocate(saldo disponible, parts left)", async () => {
    const s = await mesa();
    await manual(s, { seleccion: [entero(s.pizza)] });
    await s.f.t.mutation(api.dividir, { ...s.ana, partes: 3 });
    const r = ok(await s.f.t.mutation(api.pedirPago, { ...s.ana, clave: clave(), medio: "efectivo", forma: "partes" }));
    expect(r.monto).toBe(150000);
    expect(await s.f.t.query(api.estado, s.ana)).toMatchObject({ saldo: 300000, division: { partes: 3, enCurso: 1, pagadas: 0 } });
    identidad(await cuenta(s));
  });
});

describe("S9: every medio, the same lifecycle (reservada → pagada, or → liberada)", () => {
  it("Mercado Pago approved: reservation, then the item is paid and the hold consumed", async () => {
    const s = await mesa();
    const r = await iniciarMp(s, { seleccion: [entero(s.pizza)], propina: 5000 });
    expect(r.monto).toBe(900000);
    expect(r.row.propina).toBe(5000);
    expect(await estadosCobertura(s.f)).toEqual(["reservada"]);
    expect((await coberturas(s.f))[0]).toMatchObject({ itemId: s.pizza, sessionId: s.sessionId, monto: 900000, numerador: 1, denominador: 1, paymentId: r.pagoId });
    expect(await itemBill(s, s.pizza)).toMatchObject({ pagado: false, enProceso: true });
    await resultado(s.f, r.row, "approved");
    expect(await estadosCobertura(s.f)).toEqual(["pagada"]);
    expect((await holdsDe(s.f))[0].estado).toBe("consumida");
    expect(await itemBill(s, s.pizza)).toMatchObject({ pagado: true, enProceso: false, falta: 0 });
    const b = await cuenta(s);
    expect(b).toMatchObject({ pagado: 900000, enProceso: 0, saldo: 450000 });
    identidad(b);
  });

  it("Mercado Pago rejected: the coverage is released and the item can be chosen again", async () => {
    const s = await mesa();
    const r = await iniciarMp(s, { seleccion: [entero(s.pizza)] });
    await resultado(s.f, r.row, "rejected");
    expect(await estadosCobertura(s.f)).toEqual(["liberada"]);
    expect((await holdsDe(s.f))[0].estado).toBe("liberada");
    expect(await itemBill(s, s.pizza)).toMatchObject({ pagado: false, enProceso: false, falta: 900000 });
    const otra = ok(await pagarMp(s, { seleccion: [entero(s.pizza)] }));
    expect(otra.monto).toBe(900000);
    identidad(await cuenta(s));
  });

  it("Mercado Pago expired: MP is asked first and then the coverage is released", async () => {
    const s = await mesa();
    const r = await iniciarMp(s, { seleccion: [frac(s.pizza, 1, 2)] });
    consulta = (id) => ordenApi(id, "canceled", "expired", r.total, r.row.externalReference);
    await vencer(s.f, r.pagoId);
    expect((await pagoDe(s.f, r.pagoId))!.estado).toBe("expired");
    expect(await estadosCobertura(s.f)).toEqual(["liberada"]);
    expect(await itemBill(s, s.pizza)).toMatchObject({ enProceso: false, falta: 900000 });
    identidad(await cuenta(s));
  });

  it("efectivo: the request reserves the items; Cobrado makes them paid; a double tap changes nothing", async () => {
    const s = await mesa();
    const r = ok(await pedir(s, { seleccion: [entero(s.agua), frac(s.flan, 1, 2)] }));
    expect(r.monto).toBe(300000);
    expect(await estadosCobertura(s.f)).toEqual(["reservada", "reservada"]);
    expect(await s.f.as("mozo").mutation(api.confirmar, { pagoId: r.pagoId })).toMatchObject({ yaCobrado: false });
    expect(await estadosCobertura(s.f)).toEqual(["pagada", "pagada"]);
    const antes = await persistido(s.f);
    expect(await s.f.as("mozo").mutation(api.confirmar, { pagoId: r.pagoId })).toMatchObject({ yaCobrado: true });
    expect(await persistido(s.f)).toEqual(antes);
    expect(await itemBill(s, s.agua)).toMatchObject({ pagado: true });
    expect(await itemBill(s, s.flan)).toMatchObject({ pagado: false, falta: 150000 });
    identidad(await cuenta(s));
  });

  it("efectivo cancelled by the diner: the coverage is released", async () => {
    const s = await mesa();
    const r = ok(await pedir(s, { seleccion: [entero(s.pizza)] }));
    await s.f.t.mutation(api.cancelarMio, { ...s.ana, pagoId: r.pagoId });
    expect(await estadosCobertura(s.f)).toEqual(["liberada"]);
    expect(await itemBill(s, s.pizza)).toMatchObject({ enProceso: false, falta: 900000 });
    expect(await s.f.t.query(api.estado, s.ana)).toMatchObject({ saldo: 1350000, reservado: 0 });
  });

  it("the waiter's cobrarManual (tarjeta) pays at once; the same key returns the first payment and stores nothing", async () => {
    const s = await mesa();
    const k = clave();
    const a = await s.f.as("mozo").mutation(api.cobrarManual, { mesaId: s.mesa3, medio: "tarjeta", clave: k, forma: "items", seleccion: [entero(s.agua)], propina: 15000 });
    expect(a).toMatchObject({ monto: 150000, propina: 15000 });
    expect(await estadosCobertura(s.f)).toEqual(["pagada"]);
    const antes = await persistido(s.f);
    const b = await s.f.as("mozo").mutation(api.cobrarManual, { mesaId: s.mesa3, medio: "tarjeta", clave: k, forma: "items", seleccion: [entero(s.agua)], propina: 15000 });
    expect(b).toEqual(a);
    expect(await persistido(s.f)).toEqual(antes);
  });

  it("anular frees the coverage: the item is not paid any more and can be paid again", async () => {
    const s = await mesa();
    const a = await manual(s, { seleccion: [entero(s.pizza)] });
    await s.f.as("encargado").mutation(api.anularCobro, { pagoId: a.pagoId, motivo: "se cargó mal" });
    expect(await estadosCobertura(s.f)).toEqual(["liberada"]);
    expect(await itemBill(s, s.pizza)).toMatchObject({ pagado: false, falta: 900000 });
    const b = await cuenta(s);
    expect(b).toMatchObject({ pagado: 0, saldo: 1350000 });
    identidad(b);
    expect((await manual(s, { seleccion: [entero(s.pizza)] })).monto).toBe(900000);
  });

  it("S9: one open payment per diner access: a second items payment returns the open one and reserves nothing more", async () => {
    const s = await mesa();
    const a = ok(await pagarMp(s, { seleccion: [entero(s.pizza)] }));
    const antes = await persistido(s.f);
    const b = ok(await pagarMp(s, { seleccion: [entero(s.agua)] }));
    expect(b.pagoId).toBe(a.pagoId);
    expect(await persistido(s.f)).toEqual(antes);
    await rechazado(s.f, () => pedir(s, { seleccion: [entero(s.agua)] }), "CONFLICT");
  });

  it("S9: the tip is kept apart, an idempotent retry stores nothing, a changed saldo asks to confirm", async () => {
    const s = await mesa();
    const k = clave();
    const a = ok(await s.f.t.mutation(api.pedirPago, { ...s.ana, clave: k, medio: "tarjeta", forma: "items", seleccion: [entero(s.pizza)], propina: 90000 }));
    expect(a).toMatchObject({ monto: 900000, propina: 90000, total: 990000 });
    const antes = await persistido(s.f);
    expect(ok(await s.f.t.mutation(api.pedirPago, { ...s.ana, clave: k, medio: "tarjeta", forma: "items", seleccion: [entero(s.pizza)], propina: 90000 }))).toEqual(a);
    expect(await persistido(s.f)).toEqual(antes);
    expect(await s.f.t.query(api.estado, s.ana)).toMatchObject({ saldo: 450000, reservado: 900000 });
    const beto = await unirse(s.f, s.qr, "dispositivo-b-0002");
    const c = await s.f.t.mutation(api.pagar, { ...beto, clave: clave(), forma: "items", seleccion: [entero(s.agua)], montoConfirmado: 100 });
    expect(c).toMatchObject({ ok: false, motivo: "saldo_cambio", monto: 150000 });
    expect(await coberturas(s.f)).toHaveLength(1);
    await rechazado(s.f, () => s.f.t.mutation(api.pagar, { ...beto, clave: clave(), forma: "items", seleccion: [entero(s.agua)], propina: 150001 }), "INVALID_INPUT", "La propina no puede superar el 100 % del monto.");
  });

  it("S9: closing the table and discounts stay locked while an item reservation is active", async () => {
    const s = await mesa();
    await pedir(s, { seleccion: [entero(s.pizza)] });
    await rechazado(s.f, () => s.f.as("mozo").mutation(api.cerrar, { sessionId: s.sessionId, motivo: "se fueron" }), "CONFLICT", MSG.cierre);
    await rechazado(s.f, () => s.f.as("mozo").mutation(api.aplicar, base(s.mesa3, s.f.users.dueno, { alcance: "item", itemId: s.flan, tipo: "monto", valor: 1000 })), "CONFLICT", MSG.descuento);
  });

  it("S7 R6: a late approval after the coverage was released is accepted as an amount payment without item coverage", async () => {
    const s = await mesa();
    const r = await iniciarMp(s, { seleccion: [entero(s.pizza)] });
    consulta = (id) => ordenApi(id, "canceled", "expired", r.total, r.row.externalReference);
    await vencer(s.f, r.pagoId);
    expect(await estadosCobertura(s.f)).toEqual(["liberada"]);
    await resultado(s.f, r.row, "approved");
    const pagos = await pagosDe(s.f);
    expect(pagos.filter((p) => p.estado === "approved")).toHaveLength(1);
    expect(pagos.find((p) => p.estado === "approved")!.revision).toBeUndefined();
    expect(await estadosCobertura(s.f)).toEqual(["liberada"]);
    expect(await itemBill(s, s.pizza)).toMatchObject({ enProceso: false });
    const b = await cuenta(s);
    expect(b).toMatchObject({ pagado: 900000, saldo: 450000 });
    identidad(b);
  });

  it("S7 R6: a late approval that leaves the table over-paid goes to revision (pago_duplicado) and the invariant holds", async () => {
    const s = await mesa();
    const r = await iniciarMp(s, { seleccion: [entero(s.pizza)] });
    consulta = (id) => ordenApi(id, "canceled", "expired", r.total, r.row.externalReference);
    await vencer(s.f, r.pagoId);
    await s.f.as("mozo").mutation(api.cobrarManual, { mesaId: s.mesa3, medio: "efectivo", clave: clave(), forma: "todo" });
    await resultado(s.f, r.row, "approved");
    const tardio = (await pagosDe(s.f)).find((p) => p.medio === "mercadopago" && p.estado === "approved")!;
    expect(tardio.revision).toMatchObject({ codigo: "pago_duplicado", motivo: expect.stringContaining("pago tardío con excedente en la mesa") });
    const b = await cuenta(s);
    expect(b.saldo).toBe(-900000);
    identidad(b);
  });
});

describe("refunds of a payment by items", () => {
  const devolver = (s: S, paymentId: Id<"payments">, monto: number, estado: "refunded" | "partially_refunded") =>
    s.f.t.run(async (ctx) => {
      await ctx.db.patch(paymentId, { estado });
      await ctx.db.insert("refunds", { paymentId, monto, motivo: "error", estado: "approved", idempotencyKey: `r-${Math.random()}`, registradoPor: s.f.users.mozo, creadoEn: 1, actualizadoEn: 1 });
    });

  it("a fully refunded payment frees its items: not paid, selectable again, identity intact", async () => {
    const s = await mesa();
    const a = await manual(s, { seleccion: [entero(s.agua)] });
    await devolver(s, a.pagoId, 150000, "refunded");
    expect(await itemBill(s, s.agua)).toMatchObject({ pagado: false, falta: 150000 });
    const b = await cuenta(s);
    expect(b).toMatchObject({ pagado: 0, saldo: 1350000 });
    identidad(b);
    expect((await manual(s, { seleccion: [entero(s.agua)] })).monto).toBe(150000);
  });

  it("a partial refund raises the saldo and the identity holds (the item keeps its coverage)", async () => {
    const s = await mesa();
    const a = await manual(s, { seleccion: [entero(s.pizza)] });
    await devolver(s, a.pagoId, 100000, "partially_refunded");
    const b = await cuenta(s);
    expect(b).toMatchObject({ pagado: 800000, saldo: 550000 });
    identidad(b);
  });
});

describe("S3 L4: reassigning an item is blocked only for items with reserved or paid coverage", () => {
  it("a payment in process on OTHER items does not block; a reserved or paid item does (with the right message)", async () => {
    const s = await mesa();
    const ana = await persona(s, "Ana");
    await persona(s, "Beto");
    await pedir(s, { seleccion: [entero(s.pizza)] });
    // Agua is free: the old rule (any payment in process on the session) would have rejected this.
    await asignar(s, s.agua, [ana]);
    expect((await cuenta(s)).porPersona!.personas[0].items.map((i) => i.itemId)).toContain(s.agua);
    await rechazado(s.f, () => asignar(s, s.pizza, [ana]), "CONFLICT", MSG.asignarEnPago);
  });

  it("a partially paid item is blocked; a released one is free again", async () => {
    const s = await mesa();
    const ana = await persona(s, "Ana");
    const r = await manual(s, { seleccion: [frac(s.pizza, 1, 2)] });
    await rechazado(s.f, () => asignar(s, s.pizza, [ana]), "CONFLICT", MSG.asignarPagado);
    await s.f.as("encargado").mutation(api.anularCobro, { pagoId: r.pagoId, motivo: "error" });
    await asignar(s, s.pizza, [ana]);
  });

  it("a general payment in process (monto) no longer blocks the reassignment", async () => {
    const s = await mesa();
    const ana = await persona(s, "Ana");
    await s.f.t.mutation(api.pedirPago, { ...s.ana, clave: clave(), medio: "efectivo", forma: "monto", monto: 100000 });
    await asignar(s, s.flan, [ana]);
  });
});

describe("cuenta-en-vivo R3 S4: the bill never shows who paid", () => {
  it("items and people carry only item-level state; no payment, hold, access or person data about payers", async () => {
    const s = await mesa();
    const ana = await persona(s, "Ana");
    await asignar(s, s.pizza, [ana]);
    const r = ok(await pagarMp(s, { seleccion: [entero(s.pizza)] }));
    const b = await s.f.t.query(api.cuentaDiner, s.ana);
    expect(Object.keys(b).sort()).toEqual(["consumo", "descuentos", "enProceso", "items", "pagado", "porPersona", "saldo"]);
    expect(Object.keys(b.items[0]).sort()).toEqual(["anulado", "cantidad", "descuento", "enProceso", "falta", "itemId", "libre", "nombre", "opciones", "pagado", "precioUnitario", "subtotal"]);
    expect(Object.keys(b.porPersona!.personas[0]).sort()).toEqual(["falta", "id", "items", "nombre", "subtotal"]);
    const texto = JSON.stringify(b);
    for (const secreto of [r.pagoId, "pago", "acceso", "hold", "Comensal", s.ana.token]) expect(texto).not.toContain(secreto);
    expect(b.items[0]).toMatchObject({ enProceso: true, pagado: false });
  });

  it("cotizar without a valid access is null and an invalid token cannot pay", async () => {
    const s = await mesa();
    expect(await s.f.t.query(api.cotizar, { qrId: s.qr, token: "x", forma: "items", seleccion: [entero(s.pizza)] })).toBeNull();
    await rechazado(s.f, () => s.f.t.mutation(api.pagar, { qrId: s.qr, token: "x", clave: clave(), forma: "items", seleccion: [entero(s.pizza)] }), "NOT_FOUND");
  });

  it("the waiter needs payments.register to charge by items", async () => {
    const s = await mesa();
    await rechazado(s.f, () => s.f.as("cocina").mutation(api.cobrarManual, { mesaId: s.mesa3, medio: "efectivo", clave: clave(), forma: "items", seleccion: [entero(s.pizza)] }), "FORBIDDEN");
  });
});

describe("PRESERVE: the existing forms behave as before", () => {
  it("todo, monto and partes quote and pay the same; an unknown form is rejected by the validator", async () => {
    const s = await mesa();
    // The quote of the old forms keeps exactly its shape (no `items`, no `recortado`).
    expect(await s.f.t.query(api.cotizar, { ...s.ana, forma: "todo" })).toEqual({ monto: 1350000, propina: 0, total: 1350000, disponible: 1350000, division: null });
    expect(await s.f.t.query(api.cotizar, { ...s.ana, forma: "monto", monto: 1000 })).toMatchObject({ monto: 1000 });
    const r = await s.f.as("mozo").mutation(api.cobrarManual, { mesaId: s.mesa3, medio: "efectivo", clave: clave(), forma: "monto", monto: 500000 });
    expect(r.monto).toBe(500000);
    expect(await coberturas(s.f)).toEqual([]);
    await expect(s.f.t.query(api.cotizar, { ...s.ana, forma: "mitad" })).rejects.toThrow();
    identidad(await cuenta(s));
  });
});

describe("regression: discounts and voids after item coverage, random fractions, persona vs falta", () => {
  const descuentoItem = (s: S, itemId: Id<"orderItems">, valor: number) =>
    s.f.as("mozo").mutation(api.aplicar, base(s.mesa3, s.f.users.dueno, { alcance: "item", itemId, tipo: "porcentaje", valor }));

  it("S7 R1: a 50 % discount on an item already paid by items never overpays and keeps the identity", async () => {
    const s = await mesa();
    await manual(s, { seleccion: [entero(s.pizza)] });
    await descuentoItem(s, s.pizza, 50);
    const b = await cuenta(s);
    identidad(b);
    expect(b.descuentos).toBe(450000);
    expect(b.pagado).toBeLessThanOrEqual(b.consumo - b.descuentos);
    expect(b.saldo).toBeGreaterThanOrEqual(0);
    expect(b.enProceso).toBe(0);
  });

  it("S7: voiding a partly paid item (as encargado) and then paying todo leaves saldo 0 and the identity", async () => {
    const s = await mesa();
    await manual(s, { seleccion: [frac(s.pizza, 1, 4)] });
    await s.f.as("encargado").mutation(api.anularItem, { itemId: s.pizza, motivo: "error" });
    const antes = await cuenta(s);
    identidad(antes);
    expect(antes.saldo).toBe(225000);
    const r = await s.f.as("mozo").mutation(api.cobrarManual, { mesaId: s.mesa3, medio: "efectivo", clave: clave(), forma: "todo" });
    expect(r.monto).toBe(225000);
    const b = await cuenta(s);
    expect(b).toMatchObject({ saldo: 0, enProceso: 0 });
    expect(b.pagado).toBe(b.consumo - b.descuentos);
    identidad(b);
  });

  it.each([1, 7, 42, 2026, 99991])("R2: random 1/2..1/10 fractions on a discounted item (seed %i) never exceed the net and add up when paid", async (seed) => {
    let x = seed >>> 0;
    const rnd = () => {
      x = (x + 0x6d2b79f5) >>> 0;
      let t = x;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const s = await mesa();
    await descuentoItem(s, s.agua, 15);
    const neto = 127500;
    let suma = 0;
    for (let i = 0; i < 25; i++) {
      const d = 2 + Math.floor(rnd() * 9);
      const n = 1 + Math.floor(rnd() * d);
      const r = await manual(s, { seleccion: [frac(s.agua, n, d)] }).catch((e: { data?: { code: string } }) => {
        expect(e.data?.code).toBe("CONFLICT");
        return null;
      });
      if (r !== null) suma += r.monto;
      expect(suma).toBeLessThanOrEqual(neto);
      const it = await itemBill(s, s.agua);
      if (it.pagado) {
        expect(suma).toBe(neto);
        break;
      }
      expect(it.falta).toBe(neto - suma);
    }
    const b = await cuenta(s);
    expect(b.pagado).toBe(suma);
    identidad(b);
  });

  it("S5: each person's persona quote equals their falta; the table ends at saldo 0 with everything paid", async () => {
    const s = await mesa();
    const a = await persona(s, "Ana");
    const b = await persona(s, "Beto");
    const c = await persona(s, "Carla");
    await asignar(s, s.pizza, [a, b, c]);
    await descuentoItem(s, s.pizza, 15);
    let total = 0;
    for (const id of [a, b, c]) {
      const falta = (await cuenta(s)).porPersona!.personas.find((p) => p.id === id)!.falta;
      expect(falta).toBeGreaterThan(0);
      const q = await s.f.t.query(api.cotizar, { ...s.ana, forma: "persona", personaId: id });
      expect(q.monto).toBe(falta);
      const r = await s.f.as("mozo").mutation(api.cobrarManual, { mesaId: s.mesa3, medio: "efectivo", clave: clave(), forma: "persona", personaId: id });
      expect(r.monto).toBe(falta);
      total += r.monto;
      identidad(await cuenta(s));
    }
    const fin = await cuenta(s);
    expect(fin.saldo).toBe(0);
    expect(total).toBe(fin.consumo - fin.descuentos);
    expect(fin.porPersona!.personas.map((p) => p.falta)).toEqual([0, 0, 0]);
  });

  it("S5: persona after 1/2 of an unassigned item was paid by items: never more than the net, identity intact", async () => {
    const s = await mesa();
    const a = await persona(s, "Ana");
    const b = await persona(s, "Beto");
    const c = await persona(s, "Carla");
    await asignar(s, s.pizza, [a]);
    await asignar(s, s.agua, [b, c]);
    let total = (await manual(s, { seleccion: [frac(s.flan, 1, 2)] })).monto;
    for (const id of [a, b, c]) {
      const falta = (await cuenta(s)).porPersona!.personas.find((p) => p.id === id)!.falta;
      if (falta > 0) total += (await s.f.as("mozo").mutation(api.cobrarManual, { mesaId: s.mesa3, medio: "efectivo", clave: clave(), forma: "persona", personaId: id })).monto;
      const bill = await cuenta(s);
      identidad(bill);
      expect(total).toBeLessThanOrEqual(bill.consumo - bill.descuentos);
      expect(bill.saldo).toBeGreaterThanOrEqual(0);
    }
    expect(total).toBe(1350000);
  });
});

describe("pagosMesa:cotizarMesa: the waiter's quote (payments.register, by table)", () => {
  const cotizarMesa = (s: S, a: Args, quien: "mozo" | "cocina" = "mozo", mesaId: string = s.mesa3) =>
    s.f.as(quien).query(qry<Cotizado | null>("pagosMesa:cotizarMesa"), { mesaId, forma: "items", ...a });

  it("a staff user without payments.register is rejected", async () => {
    const s = await mesa();
    await rechazado(s.f, () => cotizarMesa(s, { seleccion: [entero(s.pizza)] }, "cocina"), "FORBIDDEN");
  });

  it("persona and items: the quote is exactly what cobrarManual then charges, and it writes nothing", async () => {
    const s = await mesa();
    const ana = await persona(s, "Ana");
    const beto = await persona(s, "Beto");
    await asignar(s, s.pizza, [ana, beto]);
    const antes = await persistido(s.f);
    const qp = (await cotizarMesa(s, { forma: "persona", personaId: ana, propina: 1000 }))!;
    expect(await persistido(s.f)).toEqual(antes);
    expect(qp).toMatchObject({ monto: 450000 + 75000 + 150000, propina: 1000, recortado: false });
    expect(qp.items.map((l) => l.itemId)).toEqual([s.pizza, s.agua, s.flan]);
    const a = await s.f.as("mozo").mutation(api.cobrarManual, { mesaId: s.mesa3, medio: "efectivo", clave: clave(), forma: "persona", personaId: ana, propina: 1000 });
    expect([a.monto, a.propina, a.total]).toEqual([qp.monto, qp.propina, qp.total]);
    // Ana's half of the agua is covered: the other half is still free and quotes the same as it charges.
    const qi = (await cotizarMesa(s, { seleccion: [frac(s.agua, 1, 2)] }))!;
    expect(qi).toMatchObject({ monto: 75000, recortado: false });
    const b = await manual(s, { seleccion: [frac(s.agua, 1, 2)] });
    expect(b.monto).toBe(qi.monto);
  });

  it("recortado when the saldo cuts the selection, with the lines that fit", async () => {
    const s = await mesa();
    await s.f.as("mozo").mutation(api.cobrarManual, { mesaId: s.mesa3, medio: "efectivo", clave: clave(), forma: "monto", monto: 600000 });
    const q = (await cotizarMesa(s, { seleccion: [entero(s.pizza), entero(s.agua)] }))!;
    expect(q).toMatchObject({ monto: 750000, disponible: 750000, recortado: true });
    expect(q.items).toEqual([{ itemId: s.agua, numerador: 1, denominador: 1, monto: 150000 }]);
  });

  it("the old forms keep the cotizar shape; no open session, a foreign or malformed id read null", async () => {
    const s = await mesa();
    expect(await cotizarMesa(s, { forma: "todo" })).toEqual({ monto: 1350000, propina: 0, total: 1350000, disponible: 1350000, division: null });
    expect(await cotizarMesa(s, { forma: "todo" }, "mozo", s.mesa5)).toBeNull();
    expect(await cotizarMesa(s, { forma: "todo" }, "mozo", "nope")).toBeNull();
  });
});
