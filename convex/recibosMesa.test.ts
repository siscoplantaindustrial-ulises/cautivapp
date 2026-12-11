// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { type Fixture, setup } from "./_test/access.fixture";
import { cartaDePrueba } from "./_test/orders.helper";

/**
 * recibo-mesa T1 (S1 S2 S3 S4 S6): the receipt of every settled table payment, asserted through
 * public functions. A diner only reads the receipt of a payment made from its own access.
 */

type Args = Record<string, unknown>;
const mut = <R = unknown>(name: string) => makeFunctionReference<"mutation", Args, R>(name);
const qry = <R = unknown>(name: string) => makeFunctionReference<"query", Args, R>(name);
type Linea = { nombre: string; variantes: string[]; cantidad: number; precioUnitario: number; total: number };
type Vista = {
  _id: Id<"recibos">;
  numero: number;
  tipo: "pago" | "devolucion";
  numeroOriginal: number | null;
  canal: "takeaway" | "viandas" | "mesa";
  mesa: number | null;
  operacion: string;
  medio: string;
  estadoPago: string;
  lineas: Linea[];
  total: number;
  propina: number | null;
  descuento: number | null;
  promo: number | null;
  pagadoAntes: number | null;
  montoDevuelto: number | null;
};
type Pedir = { ok: true; pagoId: Id<"payments">; monto: number; propina: number; total: number };

const api = {
  crearMesas: mut<{ ids: Id<"tables">[] }>("salon:crearMesas"),
  abrir: mut<{ sessionId: Id<"tableSessions"> }>("mesas:abrir"),
  solicitar: mut<{ ok: true; token: string }>("mesas:solicitar"),
  aceptar: mut("mesas:aceptar"),
  enviar: mut<{ id: Id<"orders"> }>("comandas:enviar"),
  dividir: mut("pagosMesa:dividir"),
  pedirPago: mut<Pedir>("pagosMesa:pedirPago"),
  confirmar: mut("pagosMesa:confirmarPedido"),
  pagar: mut<Pedir>("pagosMesa:pagar"),
  cobrarManual: mut<{ pagoId: Id<"payments"> }>("pagosMesa:cobrarManual"),
  crearPersona: mut<{ id: Id<"sessionPersons"> }>("personas:crear"),
  asignar: mut("personas:asignar"),
  delMiPago: qry<Vista[] | null>("recibos:deMiPagoMesa"),
  misDeMesa: qry<Vista[] | null>("recibos:misDeMesa"),
  delPago: qry<Vista[]>("recibos:delPago"),
};

const AHORA = Date.parse("2026-11-19T21:02:00-03:00");
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
  vi.setSystemTime(AHORA);
  vi.stubEnv("MP_ACCESS_TOKEN", "TEST-token");
  vi.stubEnv("SITE_URL", "https://bar.test/");
  let ord = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: RequestInit) => {
      if ((init.method ?? "GET") === "POST") {
        const id = `ORD${++ord}`;
        return Response.json({ id, checkout_url: `https://mp.test/checkout/${id}` });
      }
      return Response.json({});
    }),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

let n = 0;
const clave = () => `recibo-mesa-${String(++n).padStart(6, "0")}-abcdefgh`;
const correr = (f: Fixture) => f.t.finishAllScheduledFunctions(() => vi.runAllTimers());

async function unirse(f: Fixture, qrId: string, sessionId: Id<"tableSessions">, dispositivo: string) {
  const { token } = await f.t.mutation(api.solicitar, { qrId, dispositivo });
  const acceso = await f.t.run(async (ctx) => (await ctx.db.query("tableAccesses").collect()).find((a) => a.sessionId === sessionId && a.dispositivo === dispositivo));
  await f.as("mozo").mutation(api.aceptar, { accesoId: acceso!._id });
  return { qrId, token };
}

/** Milanesa jugosa 8.500 + Agua 1.500 = $ 10.000, table 3 with two diners (Ana, Beto), table 5 with one (Carla). */
async function mesaDe10000() {
  const f = await setup();
  const c = await cartaDePrueba(f);
  const { ids } = await f.as("dueno").mutation(api.crearMesas, { numeros: [3, 5] });
  const qr = await f.t.run(async (ctx) => Promise.all(ids.map(async (id) => (await ctx.db.get(id))!.qrId)));
  const { sessionId } = await f.as("mozo").mutation(api.abrir, { mesaId: ids[0], comensales: 3 });
  const { sessionId: sesion5 } = await f.as("mozo").mutation(api.abrir, { mesaId: ids[1], comensales: 2 });
  const ana = await unirse(f, qr[0], sessionId, "dispositivo-a-0001");
  const beto = await unirse(f, qr[0], sessionId, "dispositivo-b-0002");
  const carla = await unirse(f, qr[1], sesion5, "dispositivo-c-0003");
  await f.t.run((ctx) => ctx.db.insert("pushSubscriptions", { userId: f.users.mozo, endpoint: "https://fcm.googleapis.com/fcm/send/2", p256dh: "k", auth: "a", creadoEn: 0 }));
  const orden = (
    await f.as("mozo").mutation(api.enviar, {
      mesaId: ids[0],
      clave: `rm-${String(++n).padStart(6, "0")}-abcdefgh`,
      items: [
        { productId: c.milanesa, opciones: [c.jugosa], cantidad: 1 },
        { productId: c.agua, opciones: [], cantidad: 1 },
      ],
    })
  ).id;
  const items = await f.t.run(async (ctx) => ctx.db.query("orderItems").withIndex("by_order", (q) => q.eq("orderId", orden)).collect());
  const itemMilanesa = items.find((i) => i.nombre === "Milanesa")!._id;
  const itemAgua = items.find((i) => i.nombre === "Agua")!._id;
  return { f, c, mesa3: ids[0], sessionId, ana, beto, carla, orden, itemMilanesa, itemAgua };
}
type S = Awaited<ReturnType<typeof mesaDe10000>>;

const recibosDe = (f: Fixture) => f.t.run((ctx) => ctx.db.query("recibos").collect());
const pagoDe = (f: Fixture, id: Id<"payments">) => f.t.run((ctx) => ctx.db.get(id));
/** The diner asks to pay and the waiter confirms; the scheduled receipt runs. */
async function pedidoCobrado(s: S, quien: S["ana"], a: Args, medio = "efectivo") {
  const r = await s.f.t.mutation(api.pedirPago, { ...quien, clave: clave(), medio, ...a });
  await s.f.as("mozo").mutation(api.confirmar, { pagoId: r.pagoId });
  await correr(s.f);
  return r;
}
const cobroDelMozo = async (s: S, a: Args) => {
  const r = await s.f.as("mozo").mutation(api.cobrarManual, { mesaId: s.mesa3, medio: "efectivo", clave: clave(), ...a });
  await correr(s.f);
  return r;
};
const leer = (s: S, quien: S["ana"], pagoId: string) => s.f.t.query(api.delMiPago, { ...quien, pagoId });
const persistido = (f: Fixture) => f.t.run(async (ctx) => ({ recibos: await ctx.db.query("recibos").collect(), pagos: await ctx.db.query("payments").collect(), contador: await ctx.db.query("recibosContador").collect() }));

describe("S1 S2: what the receipt of a table payment says", () => {
  it("the waiter's full-bill payment lists every consumption, canal mesa with its number, total = what was charged", async () => {
    const s = await mesaDe10000();
    const r = await cobroDelMozo(s, { forma: "todo" });
    // S5: a full payment also takes the saldo to zero, so the full-bill receipt follows (own tests below).
    const [rec, ...resto] = (await recibosDe(s.f)).sort((a, b) => a.numero - b.numero);
    expect(resto.map((x) => x.tipo)).toEqual(["cuenta"]);
    expect(rec).toMatchObject({ numero: 1, tipo: "pago", canal: "mesa", mesa: 3, medio: "efectivo", estadoPago: "approved", total: 1000000, paymentId: r.pagoId });
    expect(rec.lineas).toEqual([
      { nombre: "Milanesa", variantes: ["Punto: Jugosa"], cantidad: 1, precioUnitario: 850000, total: 850000 },
      { nombre: "Agua", variantes: [], cantidad: 1, precioUnitario: 150000, total: 150000 },
    ]);
    expect(rec.propina).toBeUndefined();
    expect((await pagoDe(s.f, r.pagoId))!.reciboId).toBe(rec._id);
  });

  it("the tip is its own field and part of the total", async () => {
    const s = await mesaDe10000();
    await cobroDelMozo(s, { forma: "todo", propina: 100000 });
    const [rec] = await recibosDe(s.f);
    expect(rec).toMatchObject({ propina: 100000, total: 1100000 });
    expect(rec.lineas.reduce((a, l) => a + l.total, 0)).toBe(1000000);
  });

  it("a table discount shows apart on a full-bill payment (lines at their price, total what was charged)", async () => {
    const s = await mesaDe10000();
    await s.f.t.run(async (ctx) => {
      const promoId = await ctx.db.insert("promos", { nombre: "Agua gratis", tipo: "monto", valor: 150000, alcance: "producto", vigenciaDesde: "2026-01-01", vigenciaHasta: "2027-01-01", dias: [], horaDesde: "00:00", horaHasta: "23:59", usosUsados: 0, estado: "activa", creadoPor: s.f.users.dueno, creadoEn: 1, actualizadoPor: s.f.users.dueno, actualizadoEn: 1 });
      await ctx.db.patch(s.itemAgua, { promo: { promoId, nombre: "Agua gratis", tipo: "monto", valor: 150000, descuentoPorUnidad: [150000], descuentoTotal: 150000, unidadesBonificadas: 1 } });
    });
    await cobroDelMozo(s, { forma: "todo" });
    const [rec] = await recibosDe(s.f);
    expect(rec).toMatchObject({ promo: 150000, total: 850000 });
    expect(rec.descuento).toBeUndefined();
    expect(rec.lineas.reduce((a, l) => a + l.total, 0)).toBe(1000000);
  });

  it("L5: a full-bill payment after earlier ones lists everything and states what was paid before, net of refunds", async () => {
    const s = await mesaDe10000();
    const primero = await pedidoCobrado(s, s.ana, { forma: "monto", monto: 400000, propina: 40000 });
    expect((await recibosDe(s.f))[0].pagadoAntes).toBeUndefined();
    await s.f.t.run((ctx) =>
      ctx.db.insert("refunds", { paymentId: primero.pagoId, monto: 100000, motivo: "x", estado: "approved", idempotencyKey: "k-l5", registradoPor: s.f.users.dueno, creadoEn: 1, actualizadoEn: 1 }),
    );
    const r = await cobroDelMozo(s, { forma: "todo", propina: 70000 });
    const rec = (await recibosDe(s.f)).find((x) => x.paymentId === r.pagoId)!;
    expect(rec.lineas.reduce((a, l) => a + l.total, 0)).toBe(1000000);
    expect(rec).toMatchObject({ pagadoAntes: 300000, propina: 70000, total: 770000 });
    expect(rec.lineas.reduce((a, l) => a + l.total, 0) - (rec.descuento ?? 0) - (rec.promo ?? 0) - rec.pagadoAntes! + rec.propina!).toBe(rec.total);
    // The refund receipt of that payment copies the field.
    const rf = await s.f.t.run((ctx) =>
      ctx.db.insert("refunds", { paymentId: r.pagoId, monto: 50000, motivo: "y", estado: "approved", idempotencyKey: "k-l5b", registradoPor: s.f.users.dueno, creadoEn: 1, actualizadoEn: 1 }),
    );
    await s.f.t.mutation(internal.recibos.emitirDevolucion, { recordId: rf });
    expect((await recibosDe(s.f)).find((x) => x.tipo === "devolucion" && x.paymentId === r.pagoId)).toMatchObject({ pagadoAntes: 300000 });
  });

  it("equal parts: one line 'Parte X de N · Mesa M' per payment, X in payment order", async () => {
    const s = await mesaDe10000();
    await s.f.t.mutation(api.dividir, { ...s.ana, partes: 3 });
    await pedidoCobrado(s, s.ana, { forma: "partes" });
    await pedidoCobrado(s, s.beto, { forma: "partes" });
    const recs = (await recibosDe(s.f)).sort((a, b) => a.numero - b.numero);
    expect(recs.map((r) => [r.lineas.map((l) => [l.nombre, l.cantidad, l.total]), r.total])).toEqual([
      [[["Parte 1 de 3 · Mesa 3", 1, 333334]], 333334],
      [[["Parte 2 de 3 · Mesa 3", 1, 333333]], 333333],
    ]);
  });

  it("a loose amount: one line 'Pago parcial · Mesa M'", async () => {
    const s = await mesaDe10000();
    await pedidoCobrado(s, s.ana, { forma: "monto", monto: 400000, propina: 40000 });
    const [rec] = await recibosDe(s.f);
    expect(rec.lineas).toEqual([{ nombre: "Pago parcial · Mesa 3", variantes: [], cantidad: 1, precioUnitario: 400000, total: 400000 }]);
    expect(rec).toMatchObject({ canal: "mesa", mesa: 3, propina: 40000, total: 440000 });
  });

  it("by items: only the items it covered, with the fraction when it is not the whole item", async () => {
    const s = await mesaDe10000();
    await pedidoCobrado(s, s.ana, {
      forma: "items",
      seleccion: [
        { itemId: s.itemMilanesa, numerador: 1, denominador: 2 },
        { itemId: s.itemAgua, numerador: 1, denominador: 1 },
      ],
    });
    const [rec] = await recibosDe(s.f);
    expect(rec.lineas).toEqual([
      { nombre: "Milanesa", variantes: ["Punto: Jugosa", "1/2"], cantidad: 1, precioUnitario: 425000, total: 425000 },
      { nombre: "Agua", variantes: [], cantidad: 1, precioUnitario: 150000, total: 150000 },
    ]);
    expect(rec.total).toBe(575000);
  });

  it("by person: only what that person owed", async () => {
    const s = await mesaDe10000();
    const ana = (await s.f.as("mozo").mutation(api.crearPersona, { mesaId: s.mesa3, nombre: "Ana" })).id;
    const beto = (await s.f.as("mozo").mutation(api.crearPersona, { mesaId: s.mesa3, nombre: "Beto" })).id;
    await s.f.as("mozo").mutation(api.asignar, { mesaId: s.mesa3, itemId: s.itemMilanesa, personaIds: [ana] });
    await s.f.as("mozo").mutation(api.asignar, { mesaId: s.mesa3, itemId: s.itemAgua, personaIds: [beto] });
    await pedidoCobrado(s, s.beto, { forma: "persona", personaId: beto });
    const [rec] = await recibosDe(s.f);
    expect(rec.lineas.map((l) => l.nombre)).toEqual(["Agua"]);
    expect(rec.total).toBe(150000);
  });

  it("Mercado Pago from the diner: receipt with the MP operation, canal mesa", async () => {
    const s = await mesaDe10000();
    const r = await s.f.t.mutation(api.pagar, { ...s.ana, clave: clave(), forma: "todo", propina: 50000 });
    await s.f.t.action(internal.pagosOnline.crearOrden, { recordId: r.pagoId });
    const p = (await pagoDe(s.f, r.pagoId))!;
    const eventId = await s.f.t.run((ctx) =>
      ctx.db.insert("webhookEvents", { proveedor: "mercadopago", tipo: "order", recursoId: p.mpOrderId!, firmaValida: true, payload: "{}", estado: "recibido", intentos: 0, recibidoEn: 1 }),
    );
    await s.f.t.mutation(internal.pagosProceso.aplicar, {
      eventId,
      pago: { id: p.mpOrderId!, status: "processed", statusDetail: "accredited", monto: 1050000, moneda: "ARS", externalReference: p.externalReference ?? null, transaccionId: "PAYX1" },
    });
    await correr(s.f);
    const [rec] = await recibosDe(s.f);
    expect(rec).toMatchObject({ canal: "mesa", mesa: 3, medio: "mercadopago", operacion: "PAYX1", propina: 50000, total: 1050000, estadoPago: "approved" });
    expect(await leer(s, s.ana, r.pagoId)).toHaveLength(1);
    expect(await leer(s, s.beto, r.pagoId)).toBeNull();
  });

  it("a price change after the payment does not alter the receipt", async () => {
    const s = await mesaDe10000();
    await cobroDelMozo(s, { forma: "todo" });
    const antes = (await recibosDe(s.f))[0];
    await s.f.t.run(async (ctx) => {
      for (const p of await ctx.db.query("products").collect()) await ctx.db.patch(p._id, { precio: p.precio * 2 });
    });
    await correr(s.f);
    expect((await recibosDe(s.f))[0]).toEqual(antes);
  });
});

describe("S3 S4: who reads a table receipt", () => {
  it("the device that asked to pay reads it (also after the waiter charged it); lists its own", async () => {
    const s = await mesaDe10000();
    const r = await pedidoCobrado(s, s.ana, { forma: "monto", monto: 400000 });
    const vista = (await leer(s, s.ana, r.pagoId))!;
    expect(vista).toHaveLength(1);
    expect(vista[0]).toMatchObject({ numero: 1, tipo: "pago", canal: "mesa", mesa: 3, total: 400000, medio: "efectivo", montoDevuelto: null });
    expect(vista[0]).not.toHaveProperty("paymentId");
    expect(await s.f.t.query(api.misDeMesa, s.ana)).toEqual(vista);
  });

  it("another device of the same session, another table and an altered id → not found, nothing changes", async () => {
    const s = await mesaDe10000();
    const r = await pedidoCobrado(s, s.ana, { forma: "monto", monto: 400000 });
    const antes = await persistido(s.f);
    expect(await leer(s, s.beto, r.pagoId)).toBeNull();
    expect(await leer(s, s.carla, r.pagoId)).toBeNull();
    expect(await leer(s, s.ana, "no-es-un-id")).toBeNull();
    expect(await leer(s, s.ana, r.pagoId.slice(0, -2) + "zz")).toBeNull();
    expect(await leer(s, { qrId: s.ana.qrId, token: "token-que-no-existe" }, r.pagoId)).toBeNull();
    expect(await s.f.t.query(api.misDeMesa, s.beto)).toEqual([]);
    expect(await s.f.t.query(api.misDeMesa, s.carla)).toEqual([]);
    expect(await persistido(s.f)).toEqual(antes);
  });

  it("a waiter charge with no prior request has no diner; staff reprints it from the panel", async () => {
    const s = await mesaDe10000();
    const r = await cobroDelMozo(s, { forma: "todo" });
    expect(await leer(s, s.ana, r.pagoId)).toBeNull();
    expect(await s.f.t.query(api.misDeMesa, s.ana)).toEqual([]);
    const reimpresion = await s.f.as("dueno").query(api.delPago, { paymentId: r.pagoId });
    expect(reimpresion).toHaveLength(1);
    expect(reimpresion[0]).toMatchObject({ canal: "mesa", mesa: 3, total: 1000000 });
  });
});

describe("R6 S6: refunds and the retry", () => {
  it("an approved refund of a table payment gets its own receipt and the original does not change", async () => {
    const s = await mesaDe10000();
    const r = await pedidoCobrado(s, s.ana, { forma: "monto", monto: 400000, propina: 40000 });
    const original = (await recibosDe(s.f))[0];
    const refundId = await s.f.t.run((ctx) =>
      ctx.db.insert("refunds", { paymentId: r.pagoId, monto: 100000, motivo: "x", estado: "approved", idempotencyKey: "k1", registradoPor: s.f.users.dueno, creadoEn: 1, actualizadoEn: 1 }),
    );
    await s.f.t.mutation(internal.recibos.emitirDevolucion, { recordId: refundId });
    const recs = (await recibosDe(s.f)).sort((a, b) => a.numero - b.numero);
    expect(recs).toHaveLength(2);
    expect(recs[0]).toEqual(original);
    expect(recs[1]).toMatchObject({ tipo: "devolucion", canal: "mesa", mesa: 3, montoDevuelto: 100000, propina: 40000, reciboOriginalId: original._id });
    expect(recs[1].lineas).toEqual(original.lineas);
    expect((await leer(s, s.ana, r.pagoId))!.map((v) => v.tipo)).toEqual(["pago", "devolucion"]);
  });

  it("a payment whose receipt failed stays approved and the reconciliation re-schedules it", async () => {
    const s = await mesaDe10000();
    const r = await s.f.t.mutation(api.pedirPago, { ...s.ana, clave: clave(), medio: "efectivo", forma: "todo" });
    await s.f.as("mozo").mutation(api.confirmar, { pagoId: r.pagoId });
    // The scheduled issue never ran (a failure): approved, no receipt.
    expect(await recibosDe(s.f)).toEqual([]);
    const sinRecibo = (await pagoDe(s.f, r.pagoId))!;
    expect(sinRecibo.estado).toBe("approved");
    expect(sinRecibo.reciboId).toBeUndefined();
    const resumen = await s.f.t.mutation(internal.conciliacion.conciliar, {});
    expect(resumen.recibos).toBe(1);
    await correr(s.f);
    expect((await recibosDe(s.f)).map((x) => x.tipo).sort()).toEqual(["cuenta", "pago"]);
    expect(await pagoDe(s.f, r.pagoId)).toMatchObject({ estado: "approved", reciboId: expect.anything() });
  });
});

type VistaCuenta = Vista & { pagos: { medio: string; monto: number }[] | null };
const cuentas = async (f: Fixture) => (await recibosDe(f)).filter((r) => r.tipo === "cuenta");
const cuentaDe = (s: S, quien: { qrId: string; token: string }) => s.f.t.query(qry<VistaCuenta | null>("recibos:deCuentaMesa"), quien);

describe("S5: the full-bill receipt when the table balance reaches zero", () => {
  it("one full payment issues the payment receipt and the full-bill one, same numbering, snapshot of every consumption", async () => {
    const s = await mesaDe10000();
    const r = await cobroDelMozo(s, { forma: "todo" });
    const recs = (await recibosDe(s.f)).sort((a, b) => a.numero - b.numero);
    expect(recs.map((x) => [x.numero, x.tipo])).toEqual([[1, "pago"], [2, "cuenta"]]);
    expect(recs[1]).toMatchObject({ canal: "mesa", mesa: 3, estadoPago: "approved", total: 1000000, pagos: [{ medio: "efectivo", monto: 1000000 }] });
    expect(recs[1].paymentId).toBeUndefined();
    expect(recs[1].lineas).toEqual([
      { nombre: "Milanesa", variantes: ["Punto: Jugosa"], cantidad: 1, precioUnitario: 850000, total: 850000 },
      { nombre: "Agua", variantes: [], cantidad: 1, precioUnitario: 150000, total: 150000 },
    ]);
    expect((await pagoDe(s.f, r.pagoId))!.reciboId).toBe(recs[0]._id);
  });

  it("partial payments by two paths (diner request confirmed + waiter) issue it only at zero, payments grouped by medio with tip apart", async () => {
    const s = await mesaDe10000();
    await pedidoCobrado(s, s.ana, { forma: "monto", monto: 400000, propina: 20000 });
    expect(await cuentas(s.f)).toEqual([]);
    expect(await cuentaDe(s, s.ana)).toBeNull();
    await cobroDelMozo(s, { forma: "monto", monto: 300000, medio: "transferencia" });
    expect(await cuentas(s.f)).toEqual([]);
    await cobroDelMozo(s, { forma: "todo", propina: 30000 });
    const [c, ...resto] = await cuentas(s.f);
    expect(resto).toEqual([]);
    expect(c.numero).toBe(4);
    expect(c.propina).toBe(50000);
    expect(c.lineas.reduce((a, l) => a + l.total, 0)).toBe(1000000);
    expect([...c.pagos!].sort((a, b) => a.medio.localeCompare(b.medio))).toEqual([
      { medio: "efectivo", monto: 400000 + 20000 + 300000 + 30000 },
      { medio: "transferencia", monto: 300000 },
    ]);
    expect(c.total).toBe(1000000 + 50000);
  });

  it("is idempotent: repeating the issue, the retry or a late approval never makes a second one", async () => {
    const s = await mesaDe10000();
    const a = await cobroDelMozo(s, { forma: "todo" });
    await s.f.t.mutation(internal.recibos.emitirPago, { recordId: a.pagoId });
    await s.f.t.mutation(internal.conciliacion.conciliar, {});
    await correr(s.f);
    expect(await cuentas(s.f)).toHaveLength(1);
    // A late payment over an already paid table (saldo below zero) does not issue another one.
    await s.f.t.run(async (ctx) => {
      const p = (await ctx.db.get(a.pagoId))!;
      // eslint-disable-next-line @typescript-eslint/no-unused-vars -- dropped on purpose: the copy is a new payment without receipt
      const { _id, _creationTime, reciboId, ...copia } = p;
      const id = await ctx.db.insert("payments", { ...copia, idempotencyKey: "tarde-1", creadoEn: p.creadoEn + 1 });
      await ctx.scheduler.runAfter(0, internal.recibos.emitirPago, { recordId: id });
    });
    await correr(s.f);
    expect(await cuentas(s.f)).toHaveLength(1);
  });

  it("S6: when the issue failed, the reconciliation issues the payment receipt and the full-bill one", async () => {
    const s = await mesaDe10000();
    const r = await s.f.t.mutation(api.pedirPago, { ...s.ana, clave: clave(), medio: "efectivo", forma: "todo" });
    await s.f.as("mozo").mutation(api.confirmar, { pagoId: r.pagoId });
    expect(await recibosDe(s.f)).toEqual([]);
    await s.f.t.mutation(internal.conciliacion.conciliar, {});
    await correr(s.f);
    expect((await recibosDe(s.f)).map((x) => x.tipo).sort()).toEqual(["cuenta", "pago"]);
  });

  it("R5: a price change after the balance reached zero does not alter it", async () => {
    const s = await mesaDe10000();
    await cobroDelMozo(s, { forma: "todo" });
    const antes = (await cuentas(s.f))[0];
    await s.f.t.run(async (ctx) => {
      for (const p of await ctx.db.query("products").collect()) await ctx.db.patch(p._id, { precio: p.precio * 2 });
    });
    await s.f.t.mutation(internal.conciliacion.conciliar, {});
    await correr(s.f);
    expect(await cuentas(s.f)).toEqual([antes]);
  });

  it("shows promo and discount rows data and no who-paid: lines − promo − descuento + propina = total", async () => {
    const s = await mesaDe10000();
    await s.f.t.run(async (ctx) => {
      const promoId = await ctx.db.insert("promos", { nombre: "Agua gratis", tipo: "monto", valor: 150000, alcance: "producto", vigenciaDesde: "2026-01-01", vigenciaHasta: "2027-01-01", dias: [], horaDesde: "00:00", horaHasta: "23:59", usosUsados: 0, estado: "activa", creadoPor: s.f.users.dueno, creadoEn: 1, actualizadoPor: s.f.users.dueno, actualizadoEn: 1 });
      await ctx.db.patch(s.itemAgua, { promo: { promoId, nombre: "Agua gratis", tipo: "monto", valor: 150000, descuentoPorUnidad: [150000], descuentoTotal: 150000, unidadesBonificadas: 1 } });
    });
    await cobroDelMozo(s, { forma: "todo", propina: 10000 });
    const c = (await cuentas(s.f))[0];
    expect(c).toMatchObject({ promo: 150000, propina: 10000, total: 860000 });
    expect(c.lineas.reduce((a, l) => a + l.total, 0) - c.promo! + c.propina!).toBe(c.total);
  });

  it("every device of the session reads it, with no payer data; another table, no access or a stranger → null", async () => {
    const s = await mesaDe10000();
    await pedidoCobrado(s, s.ana, { forma: "todo" });
    const deAna = (await cuentaDe(s, s.ana))!;
    expect(deAna).toMatchObject({ tipo: "cuenta", mesa: 3, total: 1000000, pagos: [{ medio: "efectivo", monto: 1000000 }] });
    expect(await cuentaDe(s, s.beto)).toEqual(deAna);
    expect(deAna).not.toHaveProperty("paymentId");
    expect(deAna).not.toHaveProperty("sessionId");
    expect(JSON.stringify(deAna)).not.toContain("dispositivo");
    expect(await cuentaDe(s, s.carla)).toBeNull();
    expect(await cuentaDe(s, { qrId: s.ana.qrId, token: "token-que-no-existe" })).toBeNull();
    expect(await cuentaDe(s, { qrId: s.carla.qrId, token: s.ana.token })).toBeNull();
  });

  it("staff with payments.register reprints it by session; a waiter charge with no diner request still issues it", async () => {
    const s = await mesaDe10000();
    await cobroDelMozo(s, { forma: "todo" });
    const rep = await s.f.as("dueno").query(qry<VistaCuenta[]>("recibos:delaCuenta"), { sessionId: s.sessionId });
    expect(rep).toHaveLength(1);
    expect(rep[0]).toMatchObject({ tipo: "cuenta", mesa: 3 });
    expect((await cuentaDe(s, s.beto))!.numero).toBe(rep[0].numero);
  });

  it("refund rule: the full-bill receipt is immutable; a refund reopening the balance and paying it again issues no second one", async () => {
    const s = await mesaDe10000();
    const a = await cobroDelMozo(s, { forma: "todo" });
    const antes = (await cuentas(s.f))[0];
    const rf = await s.f.t.run((ctx) =>
      ctx.db.insert("refunds", { paymentId: a.pagoId, monto: 1000000, motivo: "x", estado: "approved", idempotencyKey: "k-cuenta", registradoPor: s.f.users.dueno, creadoEn: 1, actualizadoEn: 1 }),
    );
    await s.f.t.mutation(internal.recibos.emitirDevolucion, { recordId: rf });
    expect(await cuentas(s.f)).toEqual([antes]);
    await cobroDelMozo(s, { forma: "todo" });
    expect(await cuentas(s.f)).toEqual([antes]);
  });
});
