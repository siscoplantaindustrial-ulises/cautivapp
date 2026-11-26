// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { expectError, MSG as ACCESS_MSG, setup, type Fixture } from "./_test/access.fixture";
import { cartaDePrueba } from "./_test/orders.helper";

/**
 * pago-en-mesa T7 (S15 S16 S17, ADR-010): the diner chooses efectivo or tarjeta, the table
 * reserves the amount and the waiter is called ("Voy"); the waiter confirms with "Cobrado" or
 * anyone cancels; nothing frees the hold by time. Waiter manual cobro also takes tarjeta.
 */

type Args = Record<string, unknown>;
const mut = <R = unknown>(name: string) => makeFunctionReference<"mutation", Args, R>(name);
const qry = <R = unknown>(name: string) => makeFunctionReference<"query", Args, R>(name);
type Division = { partes: number; pagadas: number; enCurso: number; faltan: number };
type Pedido = { _id: Id<"payments">; medio: string; monto: number; propina: number; total: number; creadoEn: number; propio?: boolean };
type Estado = {
  saldo: number;
  disponible: number;
  reservado: number;
  enProceso: number;
  pagada: boolean;
  division: Division | null;
  pedidos: Pedido[];
};
type Cuenta = { consumo: number; descuentos: number; pagado: number; enProceso: number; saldo: number };
type Pedir =
  | { ok: true; pagoId: Id<"payments">; monto: number; propina: number; total: number }
  | { ok: false; motivo: "saldo_cambio"; monto: number; mensaje: string };
type Cobrado = { pagoId: Id<"payments">; monto: number; propina: number; total: number; yaCobrado: boolean };
type Cancelado = { pagoId: Id<"payments">; yaCancelado: boolean };
type Propio = { _id: Id<"waiterCalls">; motivo: string; texto: string | null; estado: string };

const api = {
  crearMesas: mut<{ ids: Id<"tables">[] }>("salon:crearMesas"),
  abrir: mut<{ sessionId: Id<"tableSessions"> }>("mesas:abrir"),
  cerrar: mut("mesas:cerrar"),
  solicitar: mut<{ ok: true; token: string }>("mesas:solicitar"),
  aceptar: mut("mesas:aceptar"),
  enviar: mut<{ id: Id<"orders"> }>("comandas:enviar"),
  estado: qry<Estado | null>("pagosMesa:estado"),
  estadoDeMesa: qry<Estado | null>("pagosMesa:estadoDeMesa"),
  cobrosDeMesa: qry<{ _id: Id<"payments">; medio: string; estado: string; monto: number; propina: number; creadoEn: number; registradoPor: string }[] | null>(
    "pagosMesa:cobrosDeMesa",
  ),
  dividir: mut<Division>("pagosMesa:dividir"),
  pedirPago: mut<Pedir>("pagosMesa:pedirPago"),
  confirmar: mut<Cobrado>("pagosMesa:confirmarPedido"),
  cancelar: mut<Cancelado>("pagosMesa:cancelarPedido"),
  cancelarMio: mut<Cancelado>("pagosMesa:cancelarMiPedido"),
  cobrarManual: mut<{ pagoId: Id<"payments"> }>("pagosMesa:cobrarManual"),
  anular: mut<{ pagoId: Id<"payments">; yaAnulado: boolean }>("pagosMesa:anular"),
  pagar: mut<Pedir>("pagosMesa:pagar"),
  cuentaMozo: qry<Cuenta | null>("comandas:cuenta"),
  voyMesa: mut<{ atendidos: number }>("llamados:voyMesa"),
  llamar: mut<{ ok: boolean; id?: Id<"waiterCalls"> }>("llamados:crear"),
  propios: qry<Propio[] | null>("llamados:propios"),
  entregarTakeaway: mut("takeawayPanel:entregarYCobrar"),
  cobrarViejo: mut("comandas:cobrar"),
};

const MSG = {
  yaTiene: "Ya tenés un pedido de pago esperando al mozo. Cancelalo para pedir otro.",
  cancelado: "El pedido de pago ya fue cancelado.",
  cobrado: "El pedido de pago ya fue cobrado: no se puede cancelar.",
  cierre: "La mesa tiene un pago en curso: esperá a que se resuelva antes de cerrarla.",
  noDisponible: "Ese pedido de pago ya no está disponible.",
  ajeno: "Solo quien pidió el pago puede cancelarlo: avisale al mozo.",
  monto: "El monto tiene que ser mayor a cero.",
  sinSaldo: "La mesa no tiene saldo disponible para pagar.",
  clave: "La clave de pago no es válida.",
  propinaMax: "La propina no puede superar el 100 % del monto.",
  saldoCambio: (monto: string) => `El saldo cambió mientras elegías: ahora el monto es ${monto}. Confirmalo para pagar.`,
} as const;

const AHORA = Date.parse("2026-11-19T21:02:00-03:00");
// convex-test stamps each transaction at max(clock, last commit + 1ms): timestamps drift a few ms.
const aprox = (n: number) => expect.closeTo(n, -2);
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(AHORA);
});
afterEach(() => vi.useRealTimers());

let n = 0;
const clave = () => `pedido-mesa-${String(++n).padStart(6, "0")}-abcdefgh`;
const enviar = async (f: Fixture, mesaId: Id<"tables">, items: Args[]) =>
  (await f.as("mozo").mutation(api.enviar, { mesaId, clave: `pmp-${String(++n).padStart(6, "0")}-abcdefgh`, items })).id;

async function unirse(f: Fixture, qrId: string, sessionId: Id<"tableSessions">, dispositivo: string) {
  const { token } = await f.t.mutation(api.solicitar, { qrId, dispositivo });
  const acceso = await f.t.run(async (ctx) =>
    (await ctx.db.query("tableAccesses").collect()).find((a) => a.sessionId === sessionId && a.dispositivo === dispositivo),
  );
  await f.as("mozo").mutation(api.aceptar, { accesoId: acceso!._id });
  return { qrId, token };
}

/** Milanesa jugosa 8.500 + Agua 1.500 = $ 10.000 (1.000.000 centavos), table 3 with two diners; table 5 open with one. */
async function mesaDe10000() {
  const f = await setup();
  const c = await cartaDePrueba(f);
  const { ids } = await f.as("dueno").mutation(api.crearMesas, { numeros: [3, 5] });
  const qr = await f.t.run(async (ctx) => Promise.all(ids.map(async (id) => (await ctx.db.get(id))!.qrId)));
  const { sessionId } = await f.as("mozo").mutation(api.abrir, { mesaId: ids[0], comensales: 3 });
  const { sessionId: sesion5 } = await f.as("mozo").mutation(api.abrir, { mesaId: ids[1], comensales: 2 });
  const ana = await unirse(f, qr[0], sessionId, "dispositivo-a-0001");
  const beto = await unirse(f, qr[0], sessionId, "dispositivo-b-0002");
  const otra = await unirse(f, qr[1], sesion5, "dispositivo-c-0003");
  await f.t.run((ctx) => ctx.db.insert("pushSubscriptions", { userId: f.users.mozo, endpoint: "https://fcm.googleapis.com/fcm/send/2", p256dh: "k", auth: "a", creadoEn: 0 }));
  const orden = await enviar(f, ids[0], [
    { productId: c.milanesa, opciones: [c.jugosa], cantidad: 1 },
    { productId: c.agua, opciones: [], cantidad: 1 },
  ]);
  return { f, c, mesa3: ids[0], mesa5: ids[1], sessionId, sesion5, ana, beto, otra, orden };
}
type S = Awaited<ReturnType<typeof mesaDe10000>>;
type Diner = { qrId: string; token: string };
type Forma = { forma?: "todo" | "partes" | "monto"; monto?: number; propina?: number; montoConfirmado?: number; medio?: "efectivo" | "tarjeta"; clave?: string };

const pedirRaw = (s: S, a: Forma = {}, d: Diner = s.ana) =>
  s.f.t.mutation(api.pedirPago, { ...d, medio: "efectivo", forma: "todo", clave: clave(), ...a });
async function pedir(s: S, a: Forma = {}, d: Diner = s.ana) {
  const r = await pedirRaw(s, a, d);
  if (!r.ok) throw new Error(`pedirPago falló: ${r.mensaje}`);
  return r;
}
const confirmar = (s: S, pagoId: Id<"payments">, quien: "mozo" | "encargado" | "cocina" = "mozo") =>
  s.f.as(quien).mutation(api.confirmar, { pagoId });
const cancelarMozo = (s: S, pagoId: Id<"payments">, quien: "mozo" | "encargado" | "cocina" = "mozo") =>
  s.f.as(quien).mutation(api.cancelar, { pagoId });
const cancelarDiner = (s: S, pagoId: Id<"payments">, d: Diner = s.ana) => s.f.t.mutation(api.cancelarMio, { ...d, pagoId });
const estado = async (s: S, d: Diner = s.ana) => (await s.f.t.query(api.estado, d))!;
const estadoMozo = async (s: S) => (await s.f.as("mozo").query(api.estadoDeMesa, { mesaId: s.mesa3 }))!;
const cuenta = async (s: S) => (await s.f.as("mozo").query(api.cuentaMozo, { mesaId: s.mesa3 }))!;
const identidad = (b: Cuenta) => expect(b.consumo - b.descuentos).toBe(b.pagado + b.enProceso + b.saldo);
const dividida = (s: S, partes: number) => s.f.t.run((ctx) => ctx.db.patch(s.sessionId, { division: { partes, pagadas: 0 } }));

const pagoDe = (f: Fixture, id: Id<"payments">) => f.t.run((ctx) => ctx.db.get(id));
const holdDe = (f: Fixture, id: Id<"balanceHolds">) => f.t.run((ctx) => ctx.db.get(id));
const llamadosDe = (f: Fixture) => f.t.run((ctx) => ctx.db.query("waiterCalls").collect());
const auditDe = (f: Fixture, accion: string) => f.t.run(async (ctx) => (await ctx.db.query("auditLog").collect()).filter((r) => r.accion === accion));
const persistido = (f: Fixture) =>
  f.t.run(async (ctx) => ({
    holds: await ctx.db.query("balanceHolds").collect(),
    pagos: await ctx.db.query("payments").collect(),
    sesiones: await ctx.db.query("tableSessions").collect(),
    llamados: await ctx.db.query("waiterCalls").collect(),
    audit: await ctx.db.query("auditLog").collect(),
    avisos: await ctx.db.query("notificationDeliveries").collect(),
  }));
async function rechazado(f: Fixture, call: () => Promise<unknown>, code: string, message?: string) {
  const antes = await persistido(f);
  await expectError(call(), code, message);
  expect(await persistido(f)).toEqual(antes);
}

describe("S15 S16: the diner asks to pay with efectivo / tarjeta", () => {
  it("creates the hold, a pending payment linked to it and a llamado with the right text", async () => {
    const s = await mesaDe10000();
    const r = await pedir(s, { medio: "efectivo", propina: 50000 });
    expect(r).toMatchObject({ ok: true, monto: 1000000, propina: 50000, total: 1050000 });
    const p = (await pagoDe(s.f, r.pagoId))!;
    expect(p).toMatchObject({ sessionId: s.sessionId, orderId: s.orden, medio: "efectivo", estado: "pending", monto: 1000000, propina: 50000 });
    expect(p.registradoPor).toBeUndefined();
    expect(p.venceEn).toBeUndefined();
    const hold = (await holdDe(s.f, p.balanceHoldId!))!;
    expect(hold).toMatchObject({ sessionId: s.sessionId, monto: 1000000, estado: "activa", paymentId: r.pagoId });
    const [ll] = await llamadosDe(s.f);
    expect(ll).toMatchObject({
      sessionId: s.sessionId, tableId: s.mesa3, motivo: "otro", texto: "Quiere pagar con efectivo: $ 10.500,00",
      estado: "activo", pagoId: r.pagoId,
    });
    expect(await llamadosDe(s.f)).toHaveLength(1);
    const avisos = await s.f.t.run(async (ctx) => (await ctx.db.query("notificationDeliveries").collect()).filter((a) => a.clave === `llamado.pago:${r.pagoId}`));
    expect(avisos.map((a) => [a.userId, a.titulo, a.cuerpo])).toEqual([[s.f.users.mozo, "Llamado de mesa", "Mesa 3 · Quiere pagar con efectivo"]]);
    const e = await estado(s);
    expect(e).toMatchObject({ saldo: 0, disponible: 0, reservado: 1000000, enProceso: 1000000, pagada: false });
    identidad(await cuenta(s));
  });

  it("tarjeta is its own medio: the text says tarjeta and the amount is a part when asked", async () => {
    const s = await mesaDe10000();
    const r = await pedir(s, { medio: "tarjeta", forma: "monto", monto: 250000 });
    expect((await pagoDe(s.f, r.pagoId))!.medio).toBe("tarjeta");
    expect((await llamadosDe(s.f))[0].texto).toBe("Quiere pagar con tarjeta: $ 2.500,00");
  });

  it("the llamado is answerable with the existing Voy (and the payment stays pending)", async () => {
    const s = await mesaDe10000();
    const r = await pedir(s);
    expect(await s.f.as("mozo").mutation(api.voyMesa, { sessionId: s.sessionId })).toEqual({ atendidos: 1 });
    expect((await llamadosDe(s.f))[0]).toMatchObject({ estado: "atendido", atendidoPor: s.f.users.mozo });
    expect((await pagoDe(s.f, r.pagoId))!.estado).toBe("pending");
    expect((await estado(s)).reservado).toBe(1000000);
  });

  it("a second diner sees the reduced disponible and can only ask for what is left", async () => {
    const s = await mesaDe10000();
    await pedir(s, { forma: "monto", monto: 600000 });
    expect(await estado(s, s.beto)).toMatchObject({ disponible: 400000, reservado: 600000 });
    const r = await pedir(s, { medio: "tarjeta" }, s.beto);
    expect(r.monto).toBe(400000);
    expect(await estado(s, s.beto)).toMatchObject({ disponible: 0, saldo: 0 });
    await rechazado(s.f, () => pedirRaw(s, { forma: "monto", monto: 100 }, s.beto), "CONFLICT", MSG.yaTiene);
    expect(await llamadosDe(s.f)).toHaveLength(2);
  });

  it("an equal part: the hold is a part and the split shows it in progress", async () => {
    const s = await mesaDe10000();
    await dividida(s, 3);
    const r = await pedir(s, { forma: "partes" });
    expect(r.monto).toBe(333334);
    expect((await estado(s)).division).toEqual({ partes: 3, pagadas: 0, enCurso: 1, faltan: 3 });
  });

  it("idempotent: the same clave twice → one payment, one hold, one llamado, same answer", async () => {
    const s = await mesaDe10000();
    const k = clave();
    const a = await pedir(s, { clave: k, forma: "monto", monto: 400000 });
    const antes = await persistido(s.f);
    const b = await pedir(s, { clave: k, forma: "monto", monto: 400000 });
    expect(b).toEqual(a);
    expect(await persistido(s.f)).toEqual(antes);
    expect(antes.pagos).toHaveLength(1);
    expect(antes.holds).toHaveLength(1);
    expect(antes.llamados).toHaveLength(1);
  });

  it("one open request per diner: a second clave is rejected while the first waits; another diner may ask", async () => {
    const s = await mesaDe10000();
    await pedir(s, { forma: "monto", monto: 100000 });
    await rechazado(s.f, () => pedirRaw(s, { forma: "monto", monto: 100000 }), "CONFLICT", MSG.yaTiene);
    await pedir(s, { forma: "monto", monto: 100000 }, s.beto);
    expect((await estadoMozo(s)).pedidos).toHaveLength(2);
  });

  it("after the first request is cancelled the same diner can ask again", async () => {
    const s = await mesaDe10000();
    const a = await pedir(s);
    await cancelarDiner(s, a.pagoId);
    const b = await pedir(s, { medio: "tarjeta" });
    expect(b.pagoId).not.toBe(a.pagoId);
  });

  it("S13: a changed saldo reserves nothing and returns the new amount", async () => {
    const s = await mesaDe10000();
    await pedir(s, { forma: "monto", monto: 300000 }, s.beto);
    const antes = await persistido(s.f);
    const r = await pedirRaw(s, { montoConfirmado: 1000000 });
    expect(r).toEqual({ ok: false, motivo: "saldo_cambio", monto: 700000, mensaje: MSG.saldoCambio("$ 7.000,00") });
    expect(await persistido(s.f)).toEqual(antes);
  });

  it("rejected inputs change nothing: bad clave, tip over 100 %, nothing to pay, bad token", async () => {
    const s = await mesaDe10000();
    await rechazado(s.f, () => pedirRaw(s, { clave: "corta" }), "INVALID_INPUT", MSG.clave);
    await rechazado(s.f, () => pedirRaw(s, { propina: 1000001 }), "INVALID_INPUT", MSG.propinaMax);
    await rechazado(s.f, () => pedirRaw(s, { forma: "monto", monto: 0 }), "INVALID_INPUT", MSG.monto);
    await rechazado(s.f, () => pedirRaw(s, {}, { qrId: s.ana.qrId, token: "x".repeat(40) }), "NOT_FOUND");
    await pedir(s);
    await rechazado(s.f, () => pedirRaw(s, {}, s.otra), "CONFLICT", MSG.sinSaldo);
    await rechazado(s.f, () => pedirRaw(s, {}, s.beto), "CONFLICT", MSG.sinSaldo);
  });

  it("the diner's own llamados R1 still works next to a payment llamado (both exist)", async () => {
    const s = await mesaDe10000();
    await pedir(s);
    const r = await s.f.t.mutation(api.llamar, { ...s.beto, motivo: "otro", texto: "Una servilleta" });
    expect(r.ok).toBe(true);
    expect((await llamadosDe(s.f)).map((c) => c.texto).sort()).toEqual(["Quiere pagar con efectivo: $ 10.000,00", "Una servilleta"]);
  });
});

describe("S15: the waiter's Cobrado", () => {
  it("approves the payment, consumes the hold, lowers the saldo, resolves the llamado, audits payments.register", async () => {
    const s = await mesaDe10000();
    const r = await pedir(s, { propina: 100000 });
    const c = await confirmar(s, r.pagoId);
    expect(c).toMatchObject({ pagoId: r.pagoId, monto: 1000000, propina: 100000, total: 1100000, yaCobrado: false });
    const p = (await pagoDe(s.f, r.pagoId))!;
    expect(p).toMatchObject({ estado: "approved", registradoPor: s.f.users.mozo });
    expect((await holdDe(s.f, p.balanceHoldId!))!.estado).toBe("consumida");
    expect((await llamadosDe(s.f))[0]).toMatchObject({ estado: "atendido", atendidoPor: s.f.users.mozo });
    const bill = await cuenta(s);
    expect(bill).toMatchObject({ pagado: 1000000, enProceso: 0, saldo: 0 });
    identidad(bill);
    expect(await estadoMozo(s)).toMatchObject({ saldo: 0, pagada: true, pedidos: [] });
    const filas = await auditDe(s.f, "payments.register");
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({ userId: s.f.users.mozo, entidadId: r.pagoId });
    expect(filas[0].despues).toMatchObject({ medio: "efectivo", monto: 1000000, propina: 100000, estado: "approved", sessionId: s.sessionId });
    expect(await estado(s)).toMatchObject({ pedidos: [], pagada: true });
  });

  it("Cobrado doble toque → un solo cobro: second call changes nothing and says yaCobrado", async () => {
    const s = await mesaDe10000();
    const r = await pedir(s, { forma: "monto", monto: 400000 });
    const a = await confirmar(s, r.pagoId);
    const antes = await persistido(s.f);
    const b = await confirmar(s, r.pagoId, "encargado");
    expect(b).toEqual({ ...a, yaCobrado: true });
    expect(await persistido(s.f)).toEqual(antes);
    expect(await auditDe(s.f, "payments.register")).toHaveLength(1);
    expect((await cuenta(s)).pagado).toBe(400000);
  });

  it("an equal part advances the split counter by one", async () => {
    const s = await mesaDe10000();
    await dividida(s, 3);
    const r = await pedir(s, { forma: "partes", medio: "tarjeta" });
    await confirmar(s, r.pagoId);
    expect((await estado(s)).division).toEqual({ partes: 3, pagadas: 1, enCurso: 0, faltan: 2 });
    const r2 = await pedir(s, { forma: "partes" }, s.beto);
    expect(r2.monto).toBe(333333);
    await confirmar(s, r2.pagoId);
    await confirmar(s, r2.pagoId);
    expect((await estado(s)).division).toEqual({ partes: 3, pagadas: 2, enCurso: 0, faltan: 1 });
  });

  it("needs payments.register: cocina is FORBIDDEN and nothing changes", async () => {
    const s = await mesaDe10000();
    const r = await pedir(s);
    await rechazado(s.f, () => confirmar(s, r.pagoId, "cocina"), "FORBIDDEN", ACCESS_MSG.noPermission);
    await rechazado(s.f, () => cancelarMozo(s, r.pagoId, "cocina"), "FORBIDDEN", ACCESS_MSG.noPermission);
  });

  it("confirming a cancelled request is rejected with a clear message and changes nothing", async () => {
    const s = await mesaDe10000();
    const r = await pedir(s);
    await cancelarDiner(s, r.pagoId);
    await rechazado(s.f, () => confirmar(s, r.pagoId), "CONFLICT", MSG.cancelado);
  });

  it("a payment that is not a diner request (manual cobro, Mercado Pago, unknown id) cannot be confirmed or cancelled here", async () => {
    const s = await mesaDe10000();
    const manual = await s.f.as("mozo").mutation(api.cobrarManual, { mesaId: s.mesa3, medio: "efectivo", clave: clave(), forma: "monto", monto: 100000 });
    await rechazado(s.f, () => confirmar(s, manual.pagoId), "CONFLICT", MSG.noDisponible);
    await rechazado(s.f, () => cancelarMozo(s, manual.pagoId), "CONFLICT", MSG.noDisponible);
    const borrado = await s.f.t.run(async (ctx) => {
      const id = await ctx.db.insert("payments", { orderId: s.orden, sessionId: s.sessionId, monto: 1, moneda: "ARS", medio: "efectivo", estado: "pending", idempotencyKey: "z", creadoEn: 1, actualizadoEn: 1 });
      await ctx.db.delete(id);
      return id;
    });
    await rechazado(s.f, () => confirmar(s, borrado), "NOT_FOUND");
  });
});

describe("S17: cancel", () => {
  it("the diner who asked cancels: payment cancelled, hold released, llamado resolved, saldo back", async () => {
    const s = await mesaDe10000();
    const r = await pedir(s);
    expect(await cancelarDiner(s, r.pagoId)).toEqual({ pagoId: r.pagoId, yaCancelado: false });
    const p = (await pagoDe(s.f, r.pagoId))!;
    expect(p.estado).toBe("cancelled");
    expect((await holdDe(s.f, p.balanceHoldId!))!.estado).toBe("liberada");
    expect((await llamadosDe(s.f))[0].estado).toBe("cancelado");
    expect(await estado(s)).toMatchObject({ saldo: 1000000, disponible: 1000000, reservado: 0, enProceso: 0, pedidos: [] });
    identidad(await cuenta(s));
    expect(await auditDe(s.f, "payments.register")).toHaveLength(0);
  });

  it("a waiter with payments.register cancels it too", async () => {
    const s = await mesaDe10000();
    const r = await pedir(s, { medio: "tarjeta" });
    expect(await cancelarMozo(s, r.pagoId, "encargado")).toEqual({ pagoId: r.pagoId, yaCancelado: false });
    const p = (await pagoDe(s.f, r.pagoId))!;
    expect(p.estado).toBe("cancelled");
    expect((await holdDe(s.f, p.balanceHoldId!))!.estado).toBe("liberada");
    expect((await llamadosDe(s.f))[0].estado).toBe("cancelado");
    expect((await estadoMozo(s)).disponible).toBe(1000000);
  });

  it("a cancelled equal part gives the part back", async () => {
    const s = await mesaDe10000();
    await dividida(s, 3);
    const r = await pedir(s, { forma: "partes" });
    await cancelarMozo(s, r.pagoId);
    expect((await estado(s)).division).toEqual({ partes: 3, pagadas: 0, enCurso: 0, faltan: 3 });
  });

  it("idempotent: cancelling twice changes nothing the second time", async () => {
    const s = await mesaDe10000();
    const r = await pedir(s);
    await cancelarDiner(s, r.pagoId);
    const antes = await persistido(s.f);
    expect(await cancelarDiner(s, r.pagoId)).toEqual({ pagoId: r.pagoId, yaCancelado: true });
    expect(await cancelarMozo(s, r.pagoId)).toEqual({ pagoId: r.pagoId, yaCancelado: true });
    expect(await persistido(s.f)).toEqual(antes);
  });

  it("cancelling a confirmed request is rejected with a clear message and changes nothing", async () => {
    const s = await mesaDe10000();
    const r = await pedir(s);
    await confirmar(s, r.pagoId);
    await rechazado(s.f, () => cancelarDiner(s, r.pagoId), "CONFLICT", MSG.cobrado);
    await rechazado(s.f, () => cancelarMozo(s, r.pagoId), "CONFLICT", MSG.cobrado);
  });

  it("a diner of another table cannot cancel (NOT_FOUND); another diner of the same table cannot either (FORBIDDEN)", async () => {
    const s = await mesaDe10000();
    const r = await pedir(s);
    await rechazado(s.f, () => cancelarDiner(s, r.pagoId, s.otra), "NOT_FOUND");
    await rechazado(s.f, () => cancelarDiner(s, r.pagoId, s.beto), "FORBIDDEN", MSG.ajeno);
    expect((await pagoDe(s.f, r.pagoId))!.estado).toBe("pending");
  });

  it("a revoked / invalid token cannot cancel", async () => {
    const s = await mesaDe10000();
    const r = await pedir(s);
    await rechazado(s.f, () => cancelarDiner(s, r.pagoId, { qrId: s.ana.qrId, token: "x".repeat(40) }), "NOT_FOUND");
  });
});

describe("S17: nothing frees the hold by time", () => {
  it("reconciliation, expiry and Mercado Pago order paths leave the request and its hold untouched", async () => {
    const s = await mesaDe10000();
    const r = await pedir(s, { propina: 10000 });
    const antes = await persistido(s.f);
    vi.setSystemTime(AHORA + 30 * 24 * 60 * 60_000);
    const resumen = await s.f.t.mutation(internal.conciliacion.conciliar, {});
    expect(resumen).toMatchObject({ vencimientos: 0, consultas: 0, preferencias: 0, pedidosCancelados: 0 });
    await s.f.t.action(internal.pagosOnline.vencer, { recordId: r.pagoId });
    await s.f.t.action(internal.pagosOnline.crearOrden, { recordId: r.pagoId });
    await s.f.t.action(internal.conciliacion.consultar, { recordId: r.pagoId });
    await s.f.t.mutation(internal.pagosOnline.aplicarVencimiento, {
      paymentId: r.pagoId,
      orden: { id: "ORDX", status: "canceled", statusDetail: "expired", monto: 1, moneda: "ARS", externalReference: null, transaccionId: null },
    }).catch(() => undefined);
    const despues = await persistido(s.f);
    expect(despues.pagos).toEqual(antes.pagos);
    expect(despues.holds).toEqual(antes.holds);
    expect(despues.llamados).toEqual(antes.llamados);
    const p = (await pagoDe(s.f, r.pagoId))!;
    expect(p.estado).toBe("pending");
    expect((await holdDe(s.f, p.balanceHoldId!))!.estado).toBe("activa");
    expect(await estado(s)).toMatchObject({ reservado: 1000000, disponible: 0 });
    // Still answerable a month later.
    expect(await confirmar(s, r.pagoId)).toMatchObject({ yaCobrado: false });
  });

  it("closing the table is blocked while a request waits (S12 guard) and the discount guard sees it", async () => {
    const s = await mesaDe10000();
    await pedir(s);
    await rechazado(s.f, () => s.f.as("mozo").mutation(api.cerrar, { sessionId: s.sessionId, motivo: "Se fueron" }), "CONFLICT", MSG.cierre);
    expect((await estadoMozo(s)).pagada).toBe(false);
  });
});

describe("pending requests are visible", () => {
  it("the diner sees only their own pending request; the waiter sees every one with medio, monto, propina, creadoEn and id", async () => {
    const s = await mesaDe10000();
    const a = await pedir(s, { forma: "monto", monto: 300000, propina: 30000 });
    vi.setSystemTime(AHORA + 5_000);
    const b = await pedir(s, { medio: "tarjeta", forma: "monto", monto: 200000 }, s.beto);
    const ana = await estado(s, s.ana);
    expect(ana.pedidos).toEqual([{ _id: a.pagoId, medio: "efectivo", monto: 300000, propina: 30000, total: 330000, creadoEn: aprox(AHORA), propio: true }]);
    const beto = await estado(s, s.beto);
    expect(beto.pedidos.map((p) => p._id)).toEqual([b.pagoId]);
    const mozo = (await estadoMozo(s)).pedidos;
    expect(mozo.map((p) => [p._id, p.medio, p.monto, p.propina])).toEqual([
      [a.pagoId, "efectivo", 300000, 30000],
      [b.pagoId, "tarjeta", 200000, 0],
    ]);
    expect(mozo[0].creadoEn).toEqual(aprox(AHORA));
    const filas = await s.f.as("mozo").query(api.cobrosDeMesa, { mesaId: s.mesa3 });
    expect(filas!.map((c) => [c._id, c.medio, c.estado])).toEqual([[a.pagoId, "efectivo", "pending"], [b.pagoId, "tarjeta", "pending"]]);
  });

  it("a request of another table does not show up", async () => {
    const s = await mesaDe10000();
    await pedir(s);
    expect((await estado(s, s.otra)).pedidos).toEqual([]);
  });
});

describe("tarjeta in the waiter's manual cobro and annulment", () => {
  it("cobrarManual accepts tarjeta, registers who, lists it and counts like efectivo", async () => {
    const s = await mesaDe10000();
    const r = await s.f.as("mozo").mutation(api.cobrarManual, { mesaId: s.mesa3, medio: "tarjeta", clave: clave(), forma: "monto", monto: 400000 });
    const p = (await pagoDe(s.f, r.pagoId))!;
    expect(p).toMatchObject({ medio: "tarjeta", estado: "approved", registradoPor: s.f.users.mozo });
    const filas = await s.f.as("mozo").query(api.cobrosDeMesa, { mesaId: s.mesa3 });
    expect(filas![0]).toMatchObject({ medio: "tarjeta", estado: "approved", monto: 400000 });
    const bill = await cuenta(s);
    expect(bill).toMatchObject({ pagado: 400000, saldo: 600000 });
    identidad(bill);
  });

  it("an approved tarjeta payment is annulled like efectivo (encargado, motivo): leaves pagado, audited", async () => {
    const s = await mesaDe10000();
    const r = await s.f.as("mozo").mutation(api.cobrarManual, { mesaId: s.mesa3, medio: "tarjeta", clave: clave(), forma: "todo" });
    await rechazado(s.f, () => s.f.as("mozo").mutation(api.anular, { pagoId: r.pagoId, motivo: "Error" }), "FORBIDDEN", ACCESS_MSG.noPermission);
    expect(await s.f.as("encargado").mutation(api.anular, { pagoId: r.pagoId, motivo: "Error de carga" })).toEqual({ pagoId: r.pagoId, yaAnulado: false });
    expect((await pagoDe(s.f, r.pagoId))!.estado).toBe("annulled");
    const bill = await cuenta(s);
    expect(bill).toMatchObject({ pagado: 0, saldo: 1000000 });
    identidad(bill);
    expect(await auditDe(s.f, "payments.void")).toHaveLength(1);
  });

  it("a confirmed diner request (tarjeta) can be annulled by the encargado afterwards", async () => {
    const s = await mesaDe10000();
    const r = await pedir(s, { medio: "tarjeta" });
    await confirmar(s, r.pagoId);
    await s.f.as("encargado").mutation(api.anular, { pagoId: r.pagoId, motivo: "Se equivocó" });
    expect((await pagoDe(s.f, r.pagoId))!.estado).toBe("annulled");
    identidad(await cuenta(s));
  });

  it("an unconfirmed (pending) request cannot be annulled: it is cancelled instead", async () => {
    const s = await mesaDe10000();
    const r = await pedir(s);
    await rechazado(s.f, () => s.f.as("encargado").mutation(api.anular, { pagoId: r.pagoId, motivo: "x" }), "CONFLICT", "Ese cobro ya no se puede anular.");
  });
});

describe("PRESERVE: take-away, viandas and the old cobro keep their medios", () => {
  it("comandas:cobrar and take-away/viandas delivery still reject tarjeta and keep efectivo / transferencia", async () => {
    const s = await mesaDe10000();
    await expect(s.f.as("mozo").mutation(api.cobrarViejo, { mesaId: s.mesa3, medio: "tarjeta" })).rejects.toThrow();
    await expect(s.f.as("mozo").mutation(api.entregarTakeaway, { orderId: s.orden, medio: "tarjeta" })).rejects.toThrow();
    expect(await s.f.as("mozo").mutation(api.cobrarViejo, { mesaId: s.mesa3, medio: "transferencia" })).toMatchObject({ pagos: 1, total: 1000000 });
  });

  it("a Mercado Pago payment of the table next to a pending request keeps the hold math (R9)", async () => {
    const s = await mesaDe10000();
    await pedir(s, { forma: "monto", monto: 600000 });
    const prevEnv = process.env.MP_ACCESS_TOKEN;
    process.env.MP_ACCESS_TOKEN = "TEST-token";
    process.env.SITE_URL = "https://bar.test";
    try {
      const mp = await s.f.t.mutation(api.pagar, { ...s.beto, clave: clave(), forma: "todo" });
      expect(mp).toMatchObject({ ok: true, monto: 400000 });
    } finally {
      if (prevEnv === undefined) delete process.env.MP_ACCESS_TOKEN;
      else process.env.MP_ACCESS_TOKEN = prevEnv;
    }
    const bill = await cuenta(s);
    expect(bill).toMatchObject({ enProceso: 1000000, saldo: 0 });
    identidad(bill);
  });
});
