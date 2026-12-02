// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { describe, expect, it } from "vitest";
import type { Id } from "./_generated/dataModel";
import { consumirReserva, liberarReserva, reservarPago } from "./_lib/pagosMesa";
import { expectError, setup, type Fixture } from "./_test/access.fixture";
import { cartaDePrueba, type Carta } from "./_test/orders.helper";

/**
 * pago-en-mesa T1 (S2-S5, S9, S12-S14): session-level payments, balance holds, the equal-parts
 * split, the quote, the live bill with holds and the discount / close guards. ADR-010.
 * Through the public API where there is one; `reservarPago` & co. are the primitives T2/T3 call.
 */

type Args = Record<string, unknown>;
const mut = <R = unknown>(name: string) => makeFunctionReference<"mutation", Args, R>(name);
const qry = <R = unknown>(name: string) => makeFunctionReference<"query", Args, R>(name);
type Cuenta = { consumo: number; descuentos: number; pagado: number; enProceso: number; saldo: number; items: { pagado?: boolean }[] };
type Division = { partes: number; pagadas: number; enCurso: number; faltan: number };
type Estado = { saldo: number; disponible: number; reservado: number; enProceso: number; pagada: boolean; division: Division | null };
type Cotizacion = { monto: number; propina: number; total: number; disponible: number; division: Division | null };

const api = {
  crearMesas: mut<{ ids: Id<"tables">[] }>("salon:crearMesas"),
  abrir: mut<{ sessionId: Id<"tableSessions"> }>("mesas:abrir"),
  cerrar: mut("mesas:cerrar"),
  solicitar: mut<{ ok: true; token: string }>("mesas:solicitar"),
  aceptar: mut("mesas:aceptar"),
  enviar: mut<{ id: Id<"orders"> }>("comandas:enviar"),
  cobrar: mut<{ pagos: number; total: number }>("comandas:cobrar"),
  cuenta: qry<Cuenta | null>("mesas:cuenta"),
  cuentaMozo: qry<Cuenta | null>("comandas:cuenta"),
  cotizar: qry<Cotizacion | null>("pagosMesa:cotizar"),
  estado: qry<Estado | null>("pagosMesa:estado"),
  estadoDeMesa: qry<Estado | null>("pagosMesa:estadoDeMesa"),
  dividir: mut<Division>("pagosMesa:dividir"),
  aplicarDescuento: mut("descuentos:aplicar"),
  anularDescuento: mut("descuentos:anular"),
};

const MSG = {
  sinSaldo: "La mesa no tiene saldo disponible para pagar.",
  monto: "El monto tiene que ser mayor a cero.",
  superaSaldo: (disponible: string) => `El monto no puede superar el saldo disponible (${disponible}).`,
  propinaNegativa: "La propina no puede ser negativa.",
  propinaInvalida: "La propina tiene que ser un monto válido.",
  propinaMax: "La propina no puede superar el 100 % del monto.",
  partes: "Los participantes tienen que ser entre 2 y 30.",
  divisionFija: "La mesa ya empezó a pagarse por partes: no se puede cambiar la división.",
  sinDivision: "La mesa no está dividida en partes.",
  partesAgotadas: "Ya se pagaron, o están en curso, todas las partes de la mesa.",
  descuento: "La mesa tiene un pago en curso: esperá a que se resuelva antes de modificar descuentos.",
  cierre: "La mesa tiene un pago en curso: esperá a que se resuelva antes de cerrarla.",
  sinSesion: "La mesa no está abierta.",
  saldoMotivo: "La mesa tiene saldo pendiente: indicá el motivo para cerrarla.",
} as const;

/** Milanesa jugosa 8.500 + Agua 1.500 = $ 10.000 (1.000.000 centavos) → the spec's scenario. */
async function salon() {
  const f = await setup();
  const c = await cartaDePrueba(f);
  const { ids } = await f.as("dueno").mutation(api.crearMesas, { numeros: [3, 5] });
  const qr = await f.t.run(async (ctx) => Promise.all(ids.map(async (id) => (await ctx.db.get(id))!.qrId)));
  const { sessionId } = await f.as("mozo").mutation(api.abrir, { mesaId: ids[0], comensales: 30 });
  const { token } = await f.t.mutation(api.solicitar, { qrId: qr[0], dispositivo: "dispositivo-a-0001" });
  const acceso = await f.t.run(async (ctx) => (await ctx.db.query("tableAccesses").collect()).find((a) => a.sessionId === sessionId));
  await f.as("mozo").mutation(api.aceptar, { accesoId: acceso!._id });
  return { f, c, mesa3: ids[0], qr3: qr[0], token, sessionId };
}

let n = 0;
const enviar = async (f: Fixture, mesaId: Id<"tables">, items: Args[]) =>
  (await f.as("mozo").mutation(api.enviar, { mesaId, clave: `pmesa-${String(++n).padStart(6, "0")}-abcdefgh`, items })).id;
const milanesa = (c: Carta) => ({ productId: c.milanesa, opciones: [c.jugosa], cantidad: 1 });
const agua = (c: Carta) => ({ productId: c.agua, opciones: [], cantidad: 1 });
const flan = (c: Carta) => ({ productId: c.flan, opciones: [], cantidad: 1 });

/** The table's bill: milanesa + agua = 1.000.000 centavos. */
async function mesaDe10000() {
  const s = await salon();
  const orden = await enviar(s.f, s.mesa3, [milanesa(s.c), agua(s.c)]);
  return { ...s, orden };
}

type Forma = { forma: "todo" | "partes" | "monto"; monto?: number; propina?: number };
const cotizar = (s: { f: Fixture; qr3: string; token: string }, a: Forma) => s.f.t.query(api.cotizar, { qrId: s.qr3, token: s.token, ...a });
const estado = async (s: { f: Fixture; qr3: string; token: string }) => (await s.f.t.query(api.estado, { qrId: s.qr3, token: s.token }))!;
const dividir = (s: { f: Fixture; qr3: string; token: string }, partes: number) =>
  s.f.t.mutation(api.dividir, { qrId: s.qr3, token: s.token, partes });

const VENCE = 15 * 60_000;
const reservar = (s: { f: Fixture; sessionId: Id<"tableSessions"> }, a: Forma & { montoConfirmado?: number }) =>
  s.f.t.run((ctx) => reservarPago(ctx, { sessionId: s.sessionId, ...a, venceEn: Date.now() + VENCE }));
const reservarOk = async (s: { f: Fixture; sessionId: Id<"tableSessions"> }, a: Forma) => {
  const r = await reservar(s, a);
  if (!r.ok) throw new Error(`reservar falló: ${r.mensaje}`);
  return r;
};
const consumir = (f: Fixture, id: Id<"balanceHolds">) => f.t.run((ctx) => consumirReserva(ctx, id));
const liberar = (f: Fixture, id: Id<"balanceHolds">) => f.t.run((ctx) => liberarReserva(ctx, id));

const holdsDe = (f: Fixture) => f.t.run((ctx) => ctx.db.query("balanceHolds").collect());
const pagosDe = (f: Fixture) => f.t.run((ctx) => ctx.db.query("payments").collect());
/** What the rules must leave untouched when an input is rejected. */
const persistido = (f: Fixture) =>
  f.t.run(async (ctx) => ({
    holds: await ctx.db.query("balanceHolds").collect(),
    pagos: await ctx.db.query("payments").collect(),
    sesiones: await ctx.db.query("tableSessions").collect(),
    descuentos: await ctx.db.query("discounts").collect(),
    audit: await ctx.db.query("auditLog").collect(),
  }));
async function rechazado(f: Fixture, call: () => Promise<unknown>, code: string, message: string) {
  const antes = await persistido(f);
  await expectError(call(), code, message);
  expect(await persistido(f)).toEqual(antes);
}

/** A payment of the whole session (anchored to an order of it, ADR-010). */
const pagoSesion = (
  f: Fixture,
  sessionId: Id<"tableSessions">,
  orderId: Id<"orders">,
  monto: number,
  estadoPago: "approved" | "pending" | "processing",
  extra: { balanceHoldId?: Id<"balanceHolds">; propina?: number } = {},
) =>
  f.t.run((ctx) =>
    ctx.db.insert("payments", {
      orderId,
      sessionId,
      monto,
      moneda: "ARS",
      medio: estadoPago === "approved" ? "efectivo" : "mercadopago",
      estado: estadoPago,
      idempotencyKey: `k-${Math.random()}`,
      creadoEn: 1,
      actualizadoEn: 1,
      ...extra,
    }),
  );
const pagoPedido = (f: Fixture, orderId: Id<"orders">, monto: number, estadoPago: "approved" | "pending") =>
  f.t.run((ctx) =>
    ctx.db.insert("payments", {
      orderId,
      monto,
      moneda: "ARS",
      medio: "efectivo",
      estado: estadoPago,
      idempotencyKey: `k-${Math.random()}`,
      creadoEn: 1,
      actualizadoEn: 1,
    }),
  );

const identidad = (b: Cuenta) => expect(b.consumo - b.descuentos).toBe(b.pagado + b.enProceso + b.saldo);
const cuentaDe = async (s: { f: Fixture; qr3: string; token: string }) => (await s.f.t.query(api.cuenta, { qrId: s.qr3, token: s.token }))!;

describe("S2 S4 S8: the quote is computed by the server", () => {
  it("forma todo quotes the whole saldo, with no tip by default; a client monto is ignored", async () => {
    const s = await mesaDe10000();
    expect(await cotizar(s, { forma: "todo" })).toEqual({ monto: 1000000, propina: 0, total: 1000000, disponible: 1000000, division: null });
    expect((await cotizar(s, { forma: "todo", monto: 1 }))!.monto).toBe(1000000);
  });

  it("forma monto quotes exactly that amount, at the boundary 1 and disponible", async () => {
    const s = await mesaDe10000();
    expect((await cotizar(s, { forma: "monto", monto: 1 }))!.monto).toBe(1);
    expect((await cotizar(s, { forma: "monto", monto: 250000 }))!.monto).toBe(250000);
    expect((await cotizar(s, { forma: "monto", monto: 1000000 }))!.monto).toBe(1000000);
  });

  it("R3: monto 0, negative, fractional or missing is rejected", async () => {
    const s = await mesaDe10000();
    for (const monto of [0, -5, 10.5, undefined]) {
      await rechazado(s.f, () => cotizar(s, { forma: "monto", monto }), "INVALID_INPUT", MSG.monto);
    }
  });

  it("R3: monto above the disponible is rejected, with the amount that is left", async () => {
    const s = await mesaDe10000();
    await rechazado(s.f, () => cotizar(s, { forma: "monto", monto: 1000001 }), "INVALID_INPUT", MSG.superaSaldo("$ 10.000,00"));
    await reservarOk(s, { forma: "monto", monto: 400000 });
    await rechazado(s.f, () => cotizar(s, { forma: "monto", monto: 600001 }), "INVALID_INPUT", MSG.superaSaldo("$ 6.000,00"));
    expect((await cotizar(s, { forma: "monto", monto: 600000 }))!.monto).toBe(600000);
  });

  it("S8: a tip from 0 up to 100 % of the monto is kept apart from it; 101 % or negative is rejected", async () => {
    const s = await mesaDe10000();
    expect(await cotizar(s, { forma: "monto", monto: 1000, propina: 0 })).toMatchObject({ monto: 1000, propina: 0, total: 1000 });
    expect(await cotizar(s, { forma: "monto", monto: 1000, propina: 150 })).toMatchObject({ monto: 1000, propina: 150, total: 1150 });
    expect(await cotizar(s, { forma: "monto", monto: 1000, propina: 1000 })).toMatchObject({ propina: 1000, total: 2000 });
    await rechazado(s.f, () => cotizar(s, { forma: "monto", monto: 1000, propina: 1001 }), "INVALID_INPUT", MSG.propinaMax);
    await rechazado(s.f, () => cotizar(s, { forma: "monto", monto: 1000, propina: -1 }), "INVALID_INPUT", MSG.propinaNegativa);
    await rechazado(s.f, () => cotizar(s, { forma: "monto", monto: 1000, propina: 1.5 }), "INVALID_INPUT", MSG.propinaInvalida);
  });

  it("S8: the tip never reduces the saldo", async () => {
    const s = await mesaDe10000();
    const r = await reservarOk(s, { forma: "monto", monto: 400000, propina: 40000 });
    expect(r).toMatchObject({ monto: 400000, propina: 40000 });
    expect((await estado(s)).saldo).toBe(600000);
  });

  it("S14: no access (garbage token, other table) reads null", async () => {
    const s = await mesaDe10000();
    expect(await s.f.t.query(api.cotizar, { qrId: s.qr3, token: "x", forma: "todo" })).toBeNull();
    expect(await s.f.t.query(api.estado, { qrId: s.qr3, token: "x" })).toBeNull();
  });

  it("with nothing to pay (saldo 0) the quote is rejected", async () => {
    const s = await salon();
    await rechazado(s.f, () => cotizar(s, { forma: "todo" }), "CONFLICT", MSG.sinSaldo);
  });
});

describe("S3: equal parts", () => {
  it("$ 10.000 among 3 → 333334 + 333333 + 333333, each = allocate(saldo restante, partes restantes)", async () => {
    const s = await mesaDe10000();
    expect(await dividir(s, 3)).toEqual({ partes: 3, pagadas: 0, enCurso: 0, faltan: 3 });
    const montos: number[] = [];
    for (let i = 0; i < 3; i++) {
      expect((await cotizar(s, { forma: "partes" }))!.monto).toBe([333334, 333333, 333333][i]);
      const r = await reservarOk(s, { forma: "partes" });
      montos.push(r.monto);
    }
    expect(montos).toEqual([333334, 333333, 333333]);
    expect(montos.reduce((a, b) => a + b)).toBe(1000000);
    expect((await estado(s)).saldo).toBe(0);
  });

  it("each paid part is deducted: 'faltan 2 de 3' after the first, and a new comanda is absorbed by the rest", async () => {
    const s = await mesaDe10000();
    await dividir(s, 3);
    const primera = await reservarOk(s, { forma: "partes" });
    expect((await estado(s)).division).toEqual({ partes: 3, pagadas: 0, enCurso: 1, faltan: 3 });
    await pagoSesion(s.f, s.sessionId, s.orden, primera.monto, "approved", { balanceHoldId: primera.holdId });
    await consumir(s.f, primera.holdId);
    expect((await estado(s)).division).toEqual({ partes: 3, pagadas: 1, enCurso: 0, faltan: 2 });
    // 1.500 more consumed: the 2 remaining parts split saldo 816666 → 408333 each.
    await enviar(s.f, s.mesa3, [agua(s.c)]);
    expect((await estado(s)).saldo).toBe(816666);
    expect((await cotizar(s, { forma: "partes" }))!.monto).toBe(408333);
  });

  it("when every part is taken or in progress, another one is rejected", async () => {
    const s = await mesaDe10000();
    await dividir(s, 2);
    await reservarOk(s, { forma: "partes" });
    await reservarOk(s, { forma: "partes" });
    await rechazado(s.f, () => cotizar(s, { forma: "partes" }), "CONFLICT", MSG.partesAgotadas);
  });

  it("forma partes without a split is rejected", async () => {
    const s = await mesaDe10000();
    await rechazado(s.f, () => cotizar(s, { forma: "partes" }), "INVALID_INPUT", MSG.sinDivision);
  });

  it("participants 2 and 30 are accepted; 0, 1, 31 and 2.5 are rejected and leave the split as it was", async () => {
    const s = await mesaDe10000();
    expect(await dividir(s, 2)).toMatchObject({ partes: 2 });
    expect(await dividir(s, 30)).toMatchObject({ partes: 30 });
    for (const partes of [0, 1, 31, 2.5, -3]) {
      await rechazado(s.f, () => dividir(s, partes), "INVALID_INPUT", MSG.partes);
    }
    expect((await estado(s)).division).toMatchObject({ partes: 30 });
  });

  it("the split can change while no part is paid or in progress (the first diner fixes it, any can change it)", async () => {
    const s = await mesaDe10000();
    await dividir(s, 3);
    expect(await dividir(s, 5)).toEqual({ partes: 5, pagadas: 0, enCurso: 0, faltan: 5 });
    expect((await cotizar(s, { forma: "partes" }))!.monto).toBe(200000);
  });

  it("the split can NOT change once a part is in progress", async () => {
    const s = await mesaDe10000();
    await dividir(s, 3);
    await reservarOk(s, { forma: "partes" });
    await rechazado(s.f, () => dividir(s, 4), "CONFLICT", MSG.divisionFija);
  });

  it("the split can NOT change once a part is paid, even if its hold is gone", async () => {
    const s = await mesaDe10000();
    await dividir(s, 3);
    const r = await reservarOk(s, { forma: "partes" });
    await pagoSesion(s.f, s.sessionId, s.orden, r.monto, "approved", { balanceHoldId: r.holdId });
    await consumir(s.f, r.holdId);
    await rechazado(s.f, () => dividir(s, 4), "CONFLICT", MSG.divisionFija);
  });

  it("a released part hold frees the part again (and the split may change again)", async () => {
    const s = await mesaDe10000();
    await dividir(s, 3);
    const r = await reservarOk(s, { forma: "partes" });
    await liberar(s.f, r.holdId);
    expect((await estado(s)).division).toEqual({ partes: 3, pagadas: 0, enCurso: 0, faltan: 3 });
    expect(await dividir(s, 4)).toMatchObject({ partes: 4 });
  });

  it("S14: splitting needs an access; a garbage token is NOT_FOUND and writes nothing", async () => {
    const s = await mesaDe10000();
    await rechazado(s.f, () => s.f.t.mutation(api.dividir, { qrId: s.qr3, token: "x", partes: 3 }), "NOT_FOUND", undefined as unknown as string);
  });
});

describe("S5: balance holds and concurrency", () => {
  it("two people paying the whole saldo at once: one hold, the other gets nothing left", async () => {
    const s = await mesaDe10000();
    const [a, b] = await Promise.allSettled([reservar(s, { forma: "todo" }), reservar(s, { forma: "todo" })]);
    const resultados = [a, b];
    const ok = resultados.filter((r) => r.status === "fulfilled");
    const fallos = resultados.filter((r) => r.status === "rejected") as PromiseRejectedResult[];
    expect(ok).toHaveLength(1);
    expect(fallos).toHaveLength(1);
    expect((fallos[0].reason as { data: unknown }).data).toEqual({ code: "CONFLICT", message: MSG.sinSaldo });
    const holds = await holdsDe(s.f);
    expect(holds).toHaveLength(1);
    expect(holds[0]).toMatchObject({ sessionId: s.sessionId, monto: 1000000, estado: "activa" });
    expect((await estado(s)).disponible).toBe(0);
  });

  it("two simultaneous monto payments never reserve more than the saldo", async () => {
    const s = await mesaDe10000();
    const resultados = await Promise.allSettled([
      reservar(s, { forma: "monto", monto: 600000 }),
      reservar(s, { forma: "monto", monto: 600000 }),
    ]);
    expect(resultados.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rechazada = resultados.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect((rechazada.reason as { data: unknown }).data).toEqual({ code: "INVALID_INPUT", message: MSG.superaSaldo("$ 4.000,00") });
    const holds = await holdsDe(s.f);
    expect(holds.reduce((a, h) => a + h.monto, 0)).toBeLessThanOrEqual(1000000);
    expect(holds).toHaveLength(1);
  });

  it("a hold is created `activa` with its session, monto, creation and expiry", async () => {
    const s = await mesaDe10000();
    const antes = Date.now();
    const r = await reservarOk(s, { forma: "monto", monto: 250000 });
    const [h] = await holdsDe(s.f);
    expect(h._id).toBe(r.holdId);
    expect(h).toMatchObject({ sessionId: s.sessionId, monto: 250000, estado: "activa" });
    expect(h.creadoEn).toBeGreaterThanOrEqual(antes);
    expect(h.venceEn).toBeGreaterThan(h.creadoEn);
  });

  it("activa → consumida | liberada, and nothing else", async () => {
    const s = await mesaDe10000();
    const a = await reservarOk(s, { forma: "monto", monto: 100000 });
    const b = await reservarOk(s, { forma: "monto", monto: 200000 });
    expect((await estado(s)).disponible).toBe(700000);
    await liberar(s.f, a.holdId);
    expect((await estado(s)).disponible).toBe(800000);
    await consumir(s.f, b.holdId);
    const holds = await holdsDe(s.f);
    expect(holds.find((h) => h._id === a.holdId)).toMatchObject({ estado: "liberada" });
    expect(holds.find((h) => h._id === b.holdId)).toMatchObject({ estado: "consumida" });
    for (const id of [a.holdId, b.holdId]) {
      await expectError(consumir(s.f, id), "INVALID_TRANSITION");
      await expectError(liberar(s.f, id), "INVALID_TRANSITION");
    }
  });

  it("S13: a confirmed amount that no longer matches is not reserved: the new amount comes back", async () => {
    const s = await mesaDe10000();
    await reservarOk(s, { forma: "monto", monto: 400000 });
    const antes = await persistido(s.f);
    const r = await reservar(s, { forma: "todo", montoConfirmado: 1000000 });
    expect(r).toEqual({
      ok: false,
      motivo: "saldo_cambio",
      monto: 600000,
      mensaje: "El saldo cambió mientras elegías: ahora el monto es $ 6.000,00. Confirmalo para pagar.",
    });
    expect(await persistido(s.f)).toEqual(antes);
    expect(await reservar(s, { forma: "todo", montoConfirmado: 600000 })).toMatchObject({ ok: true, monto: 600000 });
  });

  it("a closed session or one with no orders can not be reserved", async () => {
    const s = await salon();
    await rechazado(s.f, () => reservar(s, { forma: "monto", monto: 100 }), "CONFLICT", MSG.sinSaldo);
    const t = await mesaDe10000();
    await t.f.as("mozo").mutation(api.cerrar, { sessionId: t.sessionId, motivo: "se fueron" });
    await rechazado(t.f, () => reservar(t, { forma: "todo" }), "CONFLICT", MSG.sinSesion);
  });
});

describe("S12: the live bill with holds and session payments", () => {
  it("'falta' drops at once with a hold: saldo and enProceso of the diner bill include it", async () => {
    const s = await mesaDe10000();
    await reservarOk(s, { forma: "monto", monto: 400000 });
    const b = await cuentaDe(s);
    expect(b).toMatchObject({ consumo: 1000000, pagado: 0, enProceso: 400000, saldo: 600000 });
    identidad(b);
    const mozo = (await s.f.as("mozo").query(api.cuentaMozo, { mesaId: s.mesa3 }))!;
    expect(mozo).toMatchObject({ enProceso: 400000, saldo: 600000 });
    expect(await estado(s)).toEqual({ saldo: 600000, disponible: 600000, reservado: 400000, enProceso: 400000, pagada: false, division: null, comensales: 30, pedidos: [], pagosMp: [] });
  });

  it("'pagada' is derived: saldo 0 and nothing in progress; a hold keeps it false", async () => {
    const s = await mesaDe10000();
    const r = await reservarOk(s, { forma: "todo" });
    expect(await estado(s)).toMatchObject({ saldo: 0, enProceso: 1000000, pagada: false });
    await pagoSesion(s.f, s.sessionId, s.orden, 1000000, "approved", { balanceHoldId: r.holdId });
    await consumir(s.f, r.holdId);
    expect(await estado(s)).toEqual({ saldo: 0, disponible: 0, reservado: 0, enProceso: 0, pagada: true, division: null, comensales: 30, pedidos: [], pagosMp: [] });
    const b = await cuentaDe(s);
    expect(b).toMatchObject({ pagado: 1000000, enProceso: 0, saldo: 0 });
    identidad(b);
  });

  it("an empty bill or a table with a saldo left is not 'pagada'", async () => {
    const s = await salon();
    expect((await estado(s)).pagada).toBe(false);
    const t = await mesaDe10000();
    expect((await estado(t)).pagada).toBe(false);
  });

  it("the waiter reads the same state of a table (payments.register); a cook can not", async () => {
    const s = await mesaDe10000();
    await reservarOk(s, { forma: "monto", monto: 250000 });
    expect(await s.f.as("mozo").query(api.estadoDeMesa, { mesaId: s.mesa3 })).toMatchObject({ saldo: 750000, reservado: 250000 });
    expect(await s.f.as("mozo").query(api.estadoDeMesa, { mesaId: "garbage" })).toBeNull();
    await expectError(s.f.as("cocina").query(api.estadoDeMesa, { mesaId: s.mesa3 }), "FORBIDDEN", "No tenés permiso para esto");
  });

  it("a payment in process without a hold counts as en proceso; once its hold is active it is not counted twice", async () => {
    const s = await mesaDe10000();
    await pagoSesion(s.f, s.sessionId, s.orden, 100000, "processing");
    expect(await estado(s)).toMatchObject({ enProceso: 100000, saldo: 900000, reservado: 0 });
    const r = await reservarOk(s, { forma: "monto", monto: 200000 });
    await pagoSesion(s.f, s.sessionId, s.orden, 200000, "pending", { balanceHoldId: r.holdId });
    expect(await estado(s)).toMatchObject({ enProceso: 300000, saldo: 700000, reservado: 200000 });
    identidad(await cuentaDe(s));
    await liberar(s.f, r.holdId);
    // released hold, payment still pending → it counts as a payment in process.
    expect(await estado(s)).toMatchObject({ enProceso: 300000, saldo: 700000, reservado: 0 });
  });

  it("per-order coverage is derived: a session payment pays the oldest orders first (items `pagado`)", async () => {
    const s = await salon();
    const a = await enviar(s.f, s.mesa3, [flan(s.c)]);
    await enviar(s.f, s.mesa3, [agua(s.c)]);
    await pagoSesion(s.f, s.sessionId, a, 300000, "approved");
    const b = await cuentaDe(s);
    expect(b.items.map((i) => i.pagado)).toEqual([true, false]);
    expect(b).toMatchObject({ pagado: 300000, saldo: 150000 });
    identidad(b);
  });

  it("a partial session payment does not mark an order paid", async () => {
    const s = await salon();
    const a = await enviar(s.f, s.mesa3, [flan(s.c)]);
    await pagoSesion(s.f, s.sessionId, a, 100000, "approved");
    const b = await cuentaDe(s);
    expect(b.items.map((i) => i.pagado)).toEqual([false]);
    expect(b.saldo).toBe(200000);
  });

  it("S9: the financial identity holds with order payments, session payments, holds and refunds", async () => {
    const s = await salon();
    const a = await enviar(s.f, s.mesa3, [flan(s.c)]);
    const b2 = await enviar(s.f, s.mesa3, [milanesa(s.c)]);
    await pagoPedido(s.f, a, 100000, "approved");
    const p = await pagoSesion(s.f, s.sessionId, b2, 500000, "approved");
    await s.f.t.run((ctx) =>
      ctx.db.insert("refunds", {
        paymentId: p,
        monto: 50000,
        motivo: "error",
        estado: "approved",
        idempotencyKey: "r-1",
        registradoPor: s.f.users.dueno,
        creadoEn: 1,
        actualizadoEn: 1,
      }),
    );
    await reservarOk(s, { forma: "monto", monto: 100000 });
    await pagoSesion(s.f, s.sessionId, b2, 50000, "pending");
    const b = await cuentaDe(s);
    expect(b).toMatchObject({ consumo: 1150000, pagado: 550000, enProceso: 150000, saldo: 450000 });
    identidad(b);
  });

  it("S9: what is paid plus what is reserved never exceeds the exigible total", async () => {
    const s = await mesaDe10000();
    await pagoSesion(s.f, s.sessionId, s.orden, 900000, "approved");
    await rechazado(s.f, () => reservar(s, { forma: "monto", monto: 100001 }), "INVALID_INPUT", MSG.superaSaldo("$ 1.000,00"));
    expect(await reservar(s, { forma: "monto", monto: 100000 })).toMatchObject({ ok: true });
    await rechazado(s.f, () => reservar(s, { forma: "monto", monto: 1 }), "CONFLICT", MSG.sinSaldo);
    const b = await cuentaDe(s);
    expect(b.pagado + b.enProceso).toBeLessThanOrEqual(b.consumo - b.descuentos);
  });

  it("the manual cobro of the whole saldo keeps working after a partial session payment", async () => {
    const s = await salon();
    const a = await enviar(s.f, s.mesa3, [flan(s.c)]);
    await enviar(s.f, s.mesa3, [agua(s.c)]);
    await pagoSesion(s.f, s.sessionId, a, 100000, "approved");
    expect(await s.f.as("mozo").mutation(api.cobrar, { mesaId: s.mesa3, medio: "efectivo" })).toEqual({ pagos: 1, total: 350000 });
    const b = await cuentaDe(s);
    expect(b).toMatchObject({ saldo: 0, pagado: 450000 });
    identidad(b);
  });

  it("the manual cobro is rejected while a hold is active (a payment in process)", async () => {
    const s = await mesaDe10000();
    await reservarOk(s, { forma: "monto", monto: 100000 });
    await rechazado(
      s.f,
      () => s.f.as("mozo").mutation(api.cobrar, { mesaId: s.mesa3, medio: "efectivo" }),
      "CONFLICT",
      "La mesa tiene un pago en proceso: esperá a que se resuelva antes de cobrar.",
    );
  });
});

describe("guards: discounts and closing with a payment in progress", () => {
  const descuento = (s: { f: Fixture; mesa3: Id<"tables"> }, clave: string) =>
    s.f.as("mozo").mutation(api.aplicarDescuento, {
      mesaId: s.mesa3,
      clave,
      alcance: "sesion",
      tipo: "porcentaje",
      valor: 10,
      motivo: "Cortesía",
      autorizadoPor: s.f.users.dueno,
    });

  it("applying a discount is rejected while there is an active hold, and works again once it is released", async () => {
    const s = await mesaDe10000();
    const r = await reservarOk(s, { forma: "monto", monto: 100000 });
    await rechazado(s.f, () => descuento(s, "descuento-0000000001"), "CONFLICT", MSG.descuento);
    await liberar(s.f, r.holdId);
    await descuento(s, "descuento-0000000001");
    expect((await cuentaDe(s)).descuentos).toBe(100000);
  });

  it("applying a discount is rejected while a session payment is in progress", async () => {
    const s = await mesaDe10000();
    await pagoSesion(s.f, s.sessionId, s.orden, 100000, "processing");
    await rechazado(s.f, () => descuento(s, "descuento-0000000002"), "CONFLICT", MSG.descuento);
  });

  it("voiding a discount is rejected while there is an active hold", async () => {
    const s = await mesaDe10000();
    const { id } = (await descuento(s, "descuento-0000000003")) as { id: Id<"discounts"> };
    const r = await reservarOk(s, { forma: "monto", monto: 100000 });
    await rechazado(s.f, () => s.f.as("mozo").mutation(api.anularDescuento, { discountId: id }), "CONFLICT", MSG.descuento);
    await liberar(s.f, r.holdId);
    await s.f.as("mozo").mutation(api.anularDescuento, { discountId: id });
    expect((await cuentaDe(s)).descuentos).toBe(0);
  });

  it("a discount only affects the orders a session payment has not covered (derived coverage)", async () => {
    const s = await salon();
    const a = await enviar(s.f, s.mesa3, [flan(s.c)]);
    await enviar(s.f, s.mesa3, [agua(s.c)]);
    await pagoSesion(s.f, s.sessionId, a, 300000, "approved");
    await descuento(s, "descuento-0000000004");
    const b = await cuentaDe(s);
    expect(b.descuentos).toBe(15000);
    identidad(b);
  });

  it("closing a table is rejected while there is an active hold, even with a motivo", async () => {
    const s = await mesaDe10000();
    const r = await reservarOk(s, { forma: "todo" });
    await rechazado(s.f, () => s.f.as("mozo").mutation(api.cerrar, { sessionId: s.sessionId, motivo: "se fueron" }), "CONFLICT", MSG.cierre);
    await rechazado(s.f, () => s.f.as("mozo").mutation(api.cerrar, { sessionId: s.sessionId }), "CONFLICT", MSG.cierre);
    await liberar(s.f, r.holdId);
    await s.f.as("mozo").mutation(api.cerrar, { sessionId: s.sessionId, motivo: "se fueron" });
    expect((await s.f.t.run((ctx) => ctx.db.get(s.sessionId)))!.estado).toBe("cerrada");
  });

  it("closing is rejected while a session payment is in progress", async () => {
    const s = await mesaDe10000();
    await pagoSesion(s.f, s.sessionId, s.orden, 100000, "pending");
    await rechazado(s.f, () => s.f.as("mozo").mutation(api.cerrar, { sessionId: s.sessionId, motivo: "x" }), "CONFLICT", MSG.cierre);
  });

  it("R10 is unchanged: saldo > 0 still asks for a motivo; a table paid at saldo 0 closes without one", async () => {
    const s = await mesaDe10000();
    // Consumed (listo) items are real balance; unprepared ones are voided on close (S7).
    await s.f.t.run(async (ctx) => {
      for (const i of await ctx.db.query("orderItems").collect()) await ctx.db.patch(i._id, { estadoPreparacion: "listo" });
    });
    await rechazado(s.f, () => s.f.as("mozo").mutation(api.cerrar, { sessionId: s.sessionId }), "INVALID_INPUT", MSG.saldoMotivo);
    const r = await reservarOk(s, { forma: "todo" });
    await pagoSesion(s.f, s.sessionId, s.orden, 1000000, "approved", { balanceHoldId: r.holdId });
    await consumir(s.f, r.holdId);
    expect((await estado(s)).pagada).toBe(true);
    await s.f.as("mozo").mutation(api.cerrar, { sessionId: s.sessionId });
    expect((await s.f.t.run((ctx) => ctx.db.get(s.sessionId)))!.estado).toBe("cerrada");
    expect(await pagosDe(s.f)).toHaveLength(1);
  });
});
