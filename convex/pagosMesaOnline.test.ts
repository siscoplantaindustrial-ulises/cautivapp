// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { pedidoCobradoDirecto, enProcesoDelPedido } from "./_lib/cobros";
import { onPagoAprobado, VENCE_MS } from "./_lib/pagosOrden";
import { PAGOS_MESA_ONLINE_MSG } from "./_lib/pagosMesaPago";
import { expectError, setup, type Fixture } from "./_test/access.fixture";
import { cartaDePrueba, type Carta } from "./_test/orders.helper";

// The "pedido nuevo" staff aviso: spied to prove a session payment never announces an order.
vi.mock("./_lib/avisosPedido", async (original) => {
  const m = await original<typeof import("./_lib/avisosPedido")>();
  return { ...m, avisarPedidoNuevo: vi.fn(m.avisarPedidoNuevo) };
});
import * as avisos from "./_lib/avisosPedido";

/**
 * pago-en-mesa T2 (S1, S5-S9): Mercado Pago for the table. The diner starts a payment (hold +
 * session payment + Mercado Pago order), approval consumes the hold, an expired hold asks Mercado
 * Pago before it is released, and a late approval is accepted or goes to review. ADR-010, ADR-004.
 */

type Args = Record<string, unknown>;
const mut = <R = unknown>(name: string) => makeFunctionReference<"mutation", Args, R>(name);
const qry = <R = unknown>(name: string) => makeFunctionReference<"query", Args, R>(name);
type Division = { partes: number; pagadas: number; enCurso: number; faltan: number };
type Estado = { saldo: number; disponible: number; reservado: number; enProceso: number; pagada: boolean; division: Division | null };
type Inicio =
  | { ok: true; pagoId: Id<"payments">; monto: number; propina: number; total: number }
  | { ok: false; motivo: "saldo_cambio"; monto: number; mensaje: string };
type Pago = { estado: string; monto: number; propina: number; total: number; checkoutUrl: string | null; falloPreferencia: boolean };

const api = {
  crearMesas: mut<{ ids: Id<"tables">[] }>("salon:crearMesas"),
  abrir: mut<{ sessionId: Id<"tableSessions"> }>("mesas:abrir"),
  solicitar: mut<{ ok: true; token: string }>("mesas:solicitar"),
  aceptar: mut("mesas:aceptar"),
  enviar: mut<{ id: Id<"orders"> }>("comandas:enviar"),
  estado: qry<Estado | null>("pagosMesa:estado"),
  cotizar: qry("pagosMesa:cotizar"),
  dividir: mut<Division>("pagosMesa:dividir"),
  pagar: mut<Inicio>("pagosMesa:pagar"),
  pago: qry<Pago | null>("pagosMesa:pago"),
};

const MSG = {
  sinSaldo: "La mesa no tiene saldo disponible para pagar.",
  monto: "El monto tiene que ser mayor a cero.",
  propinaMax: "La propina no puede superar el 100 % del monto.",
  sinDivision: "La mesa no está dividida en partes.",
  partes: "Los participantes tienen que ser entre 2 y 30.",
  clave: "La clave de pago no es válida.",
  saldoCambio: (monto: string) => `El saldo cambió mientras elegías: ahora el monto es ${monto}. Confirmalo para pagar.`,
} as const;

/** Wall-clock: any fixed instant; fake timers keep scheduled functions from running by themselves. */
const AHORA = Date.parse("2026-11-19T21:02:00-03:00");

const ESTADOS_MP = {
  approved: { status: "processed", statusDetail: "accredited" },
  rejected: { status: "failed", statusDetail: "rejected_by_bank" },
  in_process: { status: "processing", statusDetail: "in_process" },
  expired: { status: "canceled", statusDetail: "expired" },
} as const;
const mp = (id: string, estado: keyof typeof ESTADOS_MP, monto: number, ref: string | null | undefined) => ({
  id,
  ...ESTADOS_MP[estado],
  monto,
  moneda: "ARS",
  externalReference: ref ?? null,
  transaccionId: `PAY${id}`,
});
/** An order as the Orders API reports it (`GET /v1/orders/{id}`). */
const ordenApi = (id: string, status: string, detail: string | null, monto: number, ref: string | null | undefined) => ({
  id,
  status,
  status_detail: detail ?? undefined,
  total_amount: (monto / 100).toFixed(2),
  currency: "ARS",
  external_reference: ref ?? undefined,
  transactions: { payments: [{ id: `PAY${id}`, amount: (monto / 100).toFixed(2), status }] },
});

type Llamada = { url: string; method: string; body: Record<string, unknown> | null };
let llamadas: Llamada[];
let ordenesCreadas: number;
/** Mercado Pago stub: `POST /v1/orders` answers a fresh order; `GET /v1/orders/{id}` answers `consulta` (number = HTTP status). */
function stubMp(x: { consulta?: (id: string) => number | Record<string, unknown> } = {}) {
  llamadas = [];
  ordenesCreadas = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      const method = init.method ?? "GET";
      llamadas.push({ url, method, body: init.body ? JSON.parse(init.body as string) : null });
      if (method === "POST") {
        const id = `ORD${++ordenesCreadas}`;
        return Response.json({ id, checkout_url: `https://mp.test/checkout/${id}` });
      }
      const id = url.split("/").pop()!;
      const r = x.consulta?.(id) ?? ordenApi(id, "created", null, 0, undefined);
      return typeof r === "number" ? new Response(null, { status: r }) : Response.json(r);
    }),
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(AHORA);
  vi.stubEnv("MP_ACCESS_TOKEN", "TEST-token");
  vi.stubEnv("SITE_URL", "https://bar.test/");
  vi.mocked(avisos.avisarPedidoNuevo).mockClear();
  stubMp();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function unirse(f: Fixture, qrId: string, sessionId: Id<"tableSessions">, dispositivo: string) {
  const { token } = await f.t.mutation(api.solicitar, { qrId, dispositivo });
  const acceso = await f.t.run(async (ctx) => (await ctx.db.query("tableAccesses").collect()).find((a) => a.sessionId === sessionId && a.dispositivo === dispositivo));
  await f.as("mozo").mutation(api.aceptar, { accesoId: acceso!._id });
  return { qrId, token };
}

async function salon() {
  const f = await setup();
  const c = await cartaDePrueba(f);
  const { ids } = await f.as("dueno").mutation(api.crearMesas, { numeros: [3, 5] });
  const qr = await f.t.run(async (ctx) => Promise.all(ids.map(async (id) => (await ctx.db.get(id))!.qrId)));
  const { sessionId } = await f.as("mozo").mutation(api.abrir, { mesaId: ids[0], comensales: 3 });
  const { token } = await f.t.mutation(api.solicitar, { qrId: qr[0], dispositivo: "dispositivo-a-0001" });
  const acceso = await f.t.run(async (ctx) => (await ctx.db.query("tableAccesses").collect()).find((a) => a.sessionId === sessionId));
  await f.as("mozo").mutation(api.aceptar, { accesoId: acceso!._id });
  // The owner can be notified (a push subscription), so a revision leaves a visible aviso.
  await f.t.run((ctx) => ctx.db.insert("pushSubscriptions", { userId: f.users.dueno, endpoint: "https://fcm.googleapis.com/fcm/send/1", p256dh: "k", auth: "a", creadoEn: 0 }));
  return { f, c, mesa3: ids[0], qr3: qr[0], token, sessionId };
}
type S = Awaited<ReturnType<typeof salon>> & { orden: Id<"orders"> };

let n = 0;
const enviar = async (f: Fixture, mesaId: Id<"tables">, items: Args[]) =>
  (await f.as("mozo").mutation(api.enviar, { mesaId, clave: `pmol-${String(++n).padStart(6, "0")}-abcdefgh`, items })).id;
const milanesa = (c: Carta) => ({ productId: c.milanesa, opciones: [c.jugosa], cantidad: 1 });
const agua = (c: Carta) => ({ productId: c.agua, opciones: [], cantidad: 1 });

/** Milanesa jugosa 8.500 + Agua 1.500 = $ 10.000 (1.000.000 centavos). */
async function mesaDe10000() {
  const s = await salon();
  const orden = await enviar(s.f, s.mesa3, [milanesa(s.c), agua(s.c)]);
  vi.mocked(avisos.avisarPedidoNuevo).mockClear();
  return { ...s, orden };
}

type Forma = { forma: "todo" | "partes" | "monto"; monto?: number; propina?: number; montoConfirmado?: number };
let k = 0;
const clave = () => `pago-mesa-${String(++k).padStart(6, "0")}-abcdefgh`;
const pagarRaw = (s: S, a: Forma & { clave?: string }) =>
  s.f.t.mutation(api.pagar, { qrId: s.qr3, token: s.token, clave: clave(), ...a });
async function pagar(s: S, a: Forma & { clave?: string }) {
  const r = await pagarRaw(s, a);
  if (!r.ok) throw new Error(`pagar falló: ${r.mensaje}`);
  return r;
}
const estado = async (s: S) => (await s.f.t.query(api.estado, { qrId: s.qr3, token: s.token }))!;
const dividir = (s: S, partes: number) => s.f.t.mutation(api.dividir, { qrId: s.qr3, token: s.token, partes });

const pagosDe = (f: Fixture) => f.t.run((ctx) => ctx.db.query("payments").collect());
const pagoDe = (f: Fixture, id: Id<"payments">) => f.t.run((ctx) => ctx.db.get(id));
const holdsDe = (f: Fixture) => f.t.run((ctx) => ctx.db.query("balanceHolds").collect());
const holdDe = (f: Fixture, id: Id<"balanceHolds">) => f.t.run((ctx) => ctx.db.get(id));
const sesionDe = (f: Fixture, id: Id<"tableSessions">) => f.t.run((ctx) => ctx.db.get(id));
/** The owner's payment-review avisos (the kitchen / waiter ones of the comandas are not counted). */
const avisosDueno = (f: Fixture) => f.t.run(async (ctx) => (await ctx.db.query("notificationDeliveries").collect()).filter((d) => d.clave.startsWith("pago.")));
const crearOrden = (f: Fixture, recordId: Id<"payments">) => f.t.action(internal.pagosOnline.crearOrden, { recordId });
const vencer = (f: Fixture, recordId: Id<"payments">) => f.t.action(internal.pagosOnline.vencer, { recordId });
const conciliar = (f: Fixture) => f.t.mutation(internal.conciliacion.conciliar, {});

/** Starts a payment and creates its Mercado Pago order (pending, with its checkout). */
async function iniciar(s: S, a: Forma & { clave?: string }) {
  const r = await pagar(s, a);
  await crearOrden(s.f, r.pagoId);
  return { ...r, row: (await pagoDe(s.f, r.pagoId))! };
}

/** Applies an API result like a processed webhook (a signed event through `pagosProceso:aplicar`). */
async function notificar(f: Fixture, pago: ReturnType<typeof mp>) {
  const eventId = await f.t.run((ctx) =>
    ctx.db.insert("webhookEvents", {
      proveedor: "mercadopago",
      tipo: "order",
      recursoId: pago.id,
      firmaValida: true,
      payload: "{}",
      estado: "recibido",
      intentos: 0,
      recibidoEn: 1,
    }),
  );
  await f.t.mutation(internal.pagosProceso.aplicar, { eventId, pago });
}
const aprobar = (f: Fixture, p: Doc<"payments">) => notificar(f, mp(p.mpOrderId!, "approved", p.monto + (p.propina ?? 0), p.externalReference));

/** What the rules must leave untouched when an input is rejected. */
const persistido = (f: Fixture) =>
  f.t.run(async (ctx) => ({
    holds: await ctx.db.query("balanceHolds").collect(),
    pagos: await ctx.db.query("payments").collect(),
    sesiones: await ctx.db.query("tableSessions").collect(),
    ordenes: await ctx.db.query("orders").collect(),
    avisos: await ctx.db.query("notificationDeliveries").collect(),
  }));
async function rechazado(f: Fixture, call: () => Promise<unknown>, code: string, message?: string) {
  const antes = await persistido(f);
  const llamadasAntes = llamadas.length;
  await expectError(call(), code, message);
  expect(await persistido(f)).toEqual(antes);
  expect(llamadas.length).toBe(llamadasAntes);
}

describe("S1 S5: the diner starts a payment (hold + session payment + MP intent)", () => {
  it("todo: one hold for the whole saldo, one session payment anchored to a mesa order, falta drops at once", async () => {
    const s = await mesaDe10000();
    const r = await pagar(s, { forma: "todo" });
    expect(r).toMatchObject({ ok: true, monto: 1000000, propina: 0, total: 1000000 });
    const [p, ...restoP] = await pagosDe(s.f);
    const [h, ...restoH] = await holdsDe(s.f);
    expect([restoP, restoH]).toEqual([[], []]);
    expect(p).toMatchObject({
      _id: r.pagoId,
      sessionId: s.sessionId,
      orderId: s.orden,
      monto: 1000000,
      moneda: "ARS",
      medio: "mercadopago",
      estado: "created",
      balanceHoldId: h._id,
    });
    expect(p.idempotencyKey).toBeTruthy();
    expect(p.externalReference).toMatch(/^[0-9a-f]{32}$/);
    expect(h).toMatchObject({ sessionId: s.sessionId, monto: 1000000, estado: "activa", paymentId: p._id });
    expect(await estado(s)).toMatchObject({ saldo: 0, disponible: 0, reservado: 1000000, pagada: false });
    // The mesa order itself is untouched (no takeAway/vianda fields, no aviso).
    expect(avisos.avisarPedidoNuevo).not.toHaveBeenCalled();
  });

  it("the MP order charges monto + propina; the tip is kept apart and never lowers the saldo (S8)", async () => {
    const s = await mesaDe10000();
    const r = await iniciar(s, { forma: "monto", monto: 400000, propina: 40000 });
    expect(r).toMatchObject({ monto: 400000, propina: 40000, total: 440000 });
    expect(r.row).toMatchObject({ monto: 400000, propina: 40000, estado: "pending", mpOrderId: "ORD1", checkoutUrl: "https://mp.test/checkout/ORD1" });
    expect(llamadas[0].body).toMatchObject({ total_amount: "4400.00", external_reference: r.row.externalReference });
    expect(llamadas[0].body!.config).toMatchObject({ online: { success_url: "https://bar.test/mesa" } });
    expect(await estado(s)).toMatchObject({ saldo: 600000, reservado: 400000 });
  });

  it("the diner reads the checkout of its payment (only its own session's)", async () => {
    const s = await mesaDe10000();
    const r = await pagar(s, { forma: "todo" });
    const antes = await s.f.t.query(api.pago, { qrId: s.qr3, token: s.token, pagoId: r.pagoId });
    expect(antes).toMatchObject({ estado: "created", checkoutUrl: null, total: 1000000 });
    await crearOrden(s.f, r.pagoId);
    const despues = await s.f.t.query(api.pago, { qrId: s.qr3, token: s.token, pagoId: r.pagoId });
    expect(despues).toMatchObject({ estado: "pending", checkoutUrl: "https://mp.test/checkout/ORD1", falloPreferencia: false });
    expect(await s.f.t.query(api.pago, { qrId: s.qr3, token: "x", pagoId: r.pagoId })).toBeNull();
  });

  it("two people pay the whole saldo at once → one hold; the other gets what is left (never more than the saldo)", async () => {
    const s = await mesaDe10000();
    // T10 (S19): one open payment per diner access, so the second payer is another diner of the table.
    const beto = await unirse(s.f, s.qr3, s.sessionId, "dispositivo-b-0002");
    const a = await pagar(s, { forma: "monto", monto: 400000 });
    const b = await s.f.t.mutation(api.pagar, { ...beto, clave: clave(), forma: "todo" });
    expect(b.ok).toBe(true);
    expect([a.monto, b.ok ? b.monto : 0]).toEqual([400000, 600000]);
    const c = await s.f.t.mutation(api.pagar, { ...beto, clave: clave(), forma: "todo" }).catch((e: { data: unknown }) => e.data);
    // Beto already has his payment open: he gets it back; a third diner is the one who finds nothing left.
    expect(c).toMatchObject({ ok: true, pagoId: b.ok ? b.pagoId : undefined });
    const carla = await unirse(s.f, s.qr3, s.sessionId, "dispositivo-c-0003");
    const d = await s.f.t.mutation(api.pagar, { ...carla, clave: clave(), forma: "todo" }).catch((e: { data: unknown }) => e.data);
    expect(d).toEqual({ code: "CONFLICT", message: MSG.sinSaldo });
    expect((await holdsDe(s.f)).reduce((x, h) => x + h.monto, 0)).toBe(1000000);
    expect(await holdsDe(s.f)).toHaveLength(2);
    expect(await pagosDe(s.f)).toHaveLength(2);
  });

  it("the same client key is idempotent: one payment, one hold, the same answer", async () => {
    const s = await mesaDe10000();
    const key = clave();
    const a = await pagar(s, { forma: "todo", clave: key });
    const b = await pagar(s, { forma: "todo", clave: key });
    expect(b).toEqual(a);
    expect(await pagosDe(s.f)).toHaveLength(1);
    expect(await holdsDe(s.f)).toHaveLength(1);
    // The retry never takes the saldo twice.
    expect(await estado(s)).toMatchObject({ reservado: 1000000 });
  });

  it("S13: a saldo that changed is recalculated and the new amount must be confirmed; nothing is stored", async () => {
    const s = await mesaDe10000();
    const antes = await persistido(s.f);
    const r = await pagarRaw(s, { forma: "todo", montoConfirmado: 900000 });
    expect(r).toEqual({ ok: false, motivo: "saldo_cambio", monto: 1000000, mensaje: MSG.saldoCambio("$ 10.000,00") });
    expect(await persistido(s.f)).toEqual(antes);
    const ok = await pagarRaw(s, { forma: "todo", montoConfirmado: 1000000 });
    expect(ok).toMatchObject({ ok: true, monto: 1000000 });
  });

  it("rejected input stores nothing and never calls Mercado Pago", async () => {
    const s = await mesaDe10000();
    await rechazado(s.f, () => pagarRaw(s, { forma: "monto", monto: 0 }), "INVALID_INPUT", MSG.monto);
    await rechazado(s.f, () => pagarRaw(s, { forma: "monto", monto: 1000001 }), "INVALID_INPUT", "El monto no puede superar el saldo disponible ($ 10.000,00).");
    await rechazado(s.f, () => pagarRaw(s, { forma: "monto", monto: 1000, propina: 1001 }), "INVALID_INPUT", MSG.propinaMax);
    await rechazado(s.f, () => pagarRaw(s, { forma: "partes" }), "INVALID_INPUT", MSG.sinDivision);
    await rechazado(s.f, () => pagarRaw(s, { forma: "todo", clave: "corta" }), "INVALID_INPUT", MSG.clave);
    await rechazado(s.f, () => s.f.t.mutation(api.pagar, { qrId: s.qr3, token: "x", clave: clave(), forma: "todo" }), "NOT_FOUND");
    vi.stubEnv("MP_ACCESS_TOKEN", "");
    await rechazado(s.f, () => pagarRaw(s, { forma: "todo" }), "CONFLICT", PAGOS_MESA_ONLINE_MSG.sinMercadoPago);
  });

  it("with nothing to pay (saldo 0) the start is rejected", async () => {
    const s = { ...(await salon()), orden: undefined as never };
    await rechazado(s.f, () => pagarRaw(s, { forma: "todo" }), "CONFLICT", MSG.sinSaldo);
  });
});

describe("S5 S9: approval consumes the hold", () => {
  it("approved: the hold is consumida, the saldo stays lowered, the tip is not part of it, the table is pagada", async () => {
    const s = await mesaDe10000();
    const r = await iniciar(s, { forma: "todo", propina: 100000 });
    await aprobar(s.f, r.row);
    expect(await pagoDe(s.f, r.pagoId)).toMatchObject({ estado: "approved", mpPaymentId: "ORD1", propina: 100000, monto: 1000000 });
    expect(await holdDe(s.f, r.row.balanceHoldId!)).toMatchObject({ estado: "consumida" });
    expect(await estado(s)).toMatchObject({ saldo: 0, reservado: 0, enProceso: 0, pagada: true });
    expect(avisos.avisarPedidoNuevo).not.toHaveBeenCalled();
    expect(await avisosDueno(s.f)).toEqual([]);
  });

  it("a replayed approval changes nothing (one consumption)", async () => {
    const s = await mesaDe10000();
    const r = await iniciar(s, { forma: "monto", monto: 400000 });
    await aprobar(s.f, r.row);
    const antes = await persistido(s.f);
    await aprobar(s.f, r.row);
    expect(await persistido(s.f)).toEqual(antes);
    expect((await estado(s)).saldo).toBe(600000);
  });

  it("a paid part advances 'faltan 2 de 3'; the three parts pay 333334 + 333333 + 333333", async () => {
    const s = await mesaDe10000();
    await dividir(s, 3);
    const montos: number[] = [];
    for (let i = 0; i < 3; i++) {
      const r = await iniciar(s, { forma: "partes" });
      montos.push(r.monto);
      expect((await estado(s)).division).toMatchObject({ partes: 3, pagadas: i, enCurso: 1 });
      await aprobar(s.f, r.row);
      expect((await estado(s)).division).toEqual({ partes: 3, pagadas: i + 1, enCurso: 0, faltan: 2 - i });
    }
    expect(montos).toEqual([333334, 333333, 333333]);
    expect(await estado(s)).toMatchObject({ saldo: 0, pagada: true });
  });

  it("R9: an amount that does not match the attempt is never approved; the hold stays active, the owner is told", async () => {
    const s = await mesaDe10000();
    const r = await iniciar(s, { forma: "todo" });
    await notificar(s.f, mp("ORD1", "approved", 999999, r.row.externalReference));
    const p = await pagoDe(s.f, r.pagoId);
    expect(p).toMatchObject({ estado: "pending", revision: { codigo: "monto_distinto" } });
    expect(await holdDe(s.f, r.row.balanceHoldId!)).toMatchObject({ estado: "activa" });
    expect(await avisosDueno(s.f)).toHaveLength(1);
  });
});

describe("S6 R5: a hold is released only after Mercado Pago is asked", () => {
  it("expired hold with the payment still in process → MP is consulted first; the hold stays", async () => {
    const s = await mesaDe10000();
    const r = await iniciar(s, { forma: "todo" });
    stubMp({ consulta: (id) => ordenApi(id, "processing", "in_process", 1000000, r.row.externalReference) });
    vi.setSystemTime(r.row.venceEn! + 1000);
    await vencer(s.f, r.pagoId);
    expect(llamadas.filter((l) => l.method === "GET")).toHaveLength(1);
    expect(await pagoDe(s.f, r.pagoId)).toMatchObject({ estado: "processing" });
    expect(await holdDe(s.f, r.row.balanceHoldId!)).toMatchObject({ estado: "activa" });
    expect(await estado(s)).toMatchObject({ saldo: 0, reservado: 1000000 });
    // Then it is approved: the same hold is consumed.
    await aprobar(s.f, (await pagoDe(s.f, r.pagoId))!);
    expect(await holdDe(s.f, r.row.balanceHoldId!)).toMatchObject({ estado: "consumida" });
  });

  it("Mercado Pago does not answer → nothing is released", async () => {
    const s = await mesaDe10000();
    const r = await iniciar(s, { forma: "todo" });
    stubMp({ consulta: () => 500 });
    vi.setSystemTime(r.row.venceEn! + 1000);
    const antes = await persistido(s.f);
    await vencer(s.f, r.pagoId);
    expect(llamadas.filter((l) => l.method === "GET")).toHaveLength(1);
    expect(await persistido(s.f)).toEqual(antes);
  });

  it("MP confirms the order lapsed → the payment expires and the hold is released (saldo back)", async () => {
    const s = await mesaDe10000();
    const r = await iniciar(s, { forma: "todo" });
    stubMp({ consulta: (id) => ordenApi(id, "canceled", "expired", 1000000, r.row.externalReference) });
    vi.setSystemTime(r.row.venceEn! + 1000);
    await vencer(s.f, r.pagoId);
    expect(await pagoDe(s.f, r.pagoId)).toMatchObject({ estado: "expired" });
    expect(await holdDe(s.f, r.row.balanceHoldId!)).toMatchObject({ estado: "liberada" });
    expect(await estado(s)).toMatchObject({ saldo: 1000000, reservado: 0, enProceso: 0 });
  });

  it("a rejected payment releases its hold; the split stays as it was, even after a rejected 31-part change", async () => {
    const s = await mesaDe10000();
    await dividir(s, 3);
    const r = await iniciar(s, { forma: "partes" });
    const antes = (await sesionDe(s.f, s.sessionId))!.division;
    await expectError(dividir(s, 31), "INVALID_INPUT", MSG.partes);
    expect((await sesionDe(s.f, s.sessionId))!.division).toEqual(antes);
    await notificar(s.f, mp("ORD1", "rejected", r.total, r.row.externalReference));
    expect(await pagoDe(s.f, r.pagoId)).toMatchObject({ estado: "rejected" });
    expect(await holdDe(s.f, r.row.balanceHoldId!)).toMatchObject({ estado: "liberada" });
    expect((await sesionDe(s.f, s.sessionId))!.division).toEqual(antes);
    expect((await estado(s)).division).toEqual({ partes: 3, pagadas: 0, enCurso: 0, faltan: 3 });
  });

  it("an attempt whose MP order was never created cannot hold the saldo forever: the reconciliation frees it only after the checkout could not be alive", async () => {
    stubMp();
    const s = await mesaDe10000();
    const r = await pagar(s, { forma: "todo" }); // stays `created`: crearOrden never ran
    vi.setSystemTime(AHORA + VENCE_MS + 10 * 60_000);
    await conciliar(s.f);
    expect(await holdDe(s.f, (await pagoDe(s.f, r.pagoId))!.balanceHoldId!)).toMatchObject({ estado: "activa" });
    vi.setSystemTime(AHORA + 2 * VENCE_MS + 10 * 60_000);
    await conciliar(s.f);
    expect(await holdDe(s.f, (await pagoDe(s.f, r.pagoId))!.balanceHoldId!)).toMatchObject({ estado: "liberada" });
    expect((await estado(s)).saldo).toBe(1000000);
  });
});

describe("S7 R6: a payment approved after its hold was released", () => {
  /** A payment whose MP order lapsed (hold released); returns what a late approval needs. */
  async function vencido(s: S, a: Forma) {
    const r = await iniciar(s, a);
    stubMp({ consulta: (id) => ordenApi(id, "canceled", "expired", r.total, r.row.externalReference) });
    vi.setSystemTime(r.row.venceEn! + 1000);
    await vencer(s.f, r.pagoId);
    expect(await holdDe(s.f, r.row.balanceHoldId!)).toMatchObject({ estado: "liberada" });
    return r;
  }

  it("with saldo that covers it → accepted: an approved session row, no revision, no aviso", async () => {
    const s = await mesaDe10000();
    const r = await vencido(s, { forma: "monto", monto: 400000 });
    await notificar(s.f, mp("ORD1", "approved", 400000, r.row.externalReference));
    const filas = (await pagosDe(s.f)).filter((p) => p.estado === "approved");
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({ sessionId: s.sessionId, orderId: s.orden, monto: 400000, medio: "mercadopago", mpPaymentId: "ORD1" });
    expect(filas[0].revision).toBeUndefined();
    expect(await estado(s)).toMatchObject({ saldo: 600000, pagada: false });
    expect(await avisosDueno(s.f)).toEqual([]);
  });

  it("with a surplus → the payment is accepted but goes to revision, and the owner is told", async () => {
    const s = await mesaDe10000();
    const a = await vencido(s, { forma: "todo" });
    // Meanwhile somebody else pays the whole table.
    const b = await iniciar(s, { forma: "todo" });
    await notificar(s.f, mp("ORD2", "approved", 1000000, b.row.externalReference));
    expect(await estado(s)).toMatchObject({ saldo: 0, pagada: true });
    await notificar(s.f, mp("ORD1", "approved", 1000000, a.row.externalReference));
    const tarde = (await pagosDe(s.f)).find((p) => p.mpPaymentId === "ORD1" && p.estado === "approved")!;
    expect(tarde.revision).toMatchObject({ codigo: "pago_duplicado", motivo: expect.stringMatching(/excedente.*ORD1/) });
    const as = await avisosDueno(s.f);
    expect(as).toHaveLength(1);
    expect(as[0]).toMatchObject({ userId: s.f.users.dueno, estado: "pendiente" });
    const audit = await s.f.t.run((ctx) => ctx.db.query("auditLog").collect());
    expect(audit.filter((x) => x.accion === "payments.revision")).toHaveLength(1);
    // A replay neither re-audits nor re-notifies.
    await notificar(s.f, mp("ORD1", "approved", 1000000, a.row.externalReference));
    expect(await avisosDueno(s.f)).toHaveLength(1);
    expect((await pagosDe(s.f)).filter((p) => p.estado === "approved")).toHaveLength(2);
  });

  it("a part paid late advances the split when it was accepted", async () => {
    const s = await mesaDe10000();
    await dividir(s, 3);
    const r = await vencido(s, { forma: "partes" });
    expect((await estado(s)).division).toMatchObject({ pagadas: 0, enCurso: 0 });
    await notificar(s.f, mp("ORD1", "approved", r.total, r.row.externalReference));
    expect((await estado(s)).division).toMatchObject({ partes: 3, pagadas: 1, faltan: 2 });
  });

  it("an open attempt whose hold is no longer active and is then approved is a late approval too", async () => {
    const s = await mesaDe10000();
    const r = await iniciar(s, { forma: "monto", monto: 400000 });
    // Force the unusual shape: hold released while the attempt row is still open.
    await s.f.t.run((ctx) => ctx.db.patch(r.row.balanceHoldId!, { estado: "liberada", resueltaEn: 1 }));
    await notificar(s.f, mp("ORD1", "in_process", 400000, r.row.externalReference));
    await notificar(s.f, mp("ORD1", "approved", 400000, r.row.externalReference));
    expect(await pagoDe(s.f, r.pagoId)).toMatchObject({ estado: "approved" });
    expect((await pagoDe(s.f, r.pagoId))!.revision).toBeUndefined();
    expect(await estado(s)).toMatchObject({ saldo: 600000 });
  });
});

describe("S7 S9: late approvals against saldo taken by others", () => {
  const lapso = async (s: S, r: { pagoId: Id<"payments">; total: number; row: Doc<"payments"> }) => {
    stubMp({ consulta: (id) => ordenApi(id, "canceled", "expired", r.total, r.row.externalReference) });
    vi.setSystemTime(r.row.venceEn! + 1000);
    await vencer(s.f, r.pagoId);
    expect(await holdDe(s.f, r.row.balanceHoldId!)).toMatchObject({ estado: "liberada" });
  };
  const cobrado = async (s: S) => (await pagosDe(s.f)).filter((p) => p.estado === "approved").reduce((x, p) => x + p.monto, 0);

  it("two late approvals where the saldo covers only one → the second goes to revision (pago_duplicado), one aviso per revision", async () => {
    const s = await mesaDe10000();
    const a = await iniciar(s, { forma: "monto", monto: 600000 });
    await lapso(s, a);
    const b = await iniciar(s, { forma: "monto", monto: 600000 });
    await lapso(s, b);
    await notificar(s.f, mp("ORD1", "approved", 600000, a.row.externalReference));
    expect(await avisosDueno(s.f)).toEqual([]);
    await notificar(s.f, mp("ORD2", "approved", 600000, b.row.externalReference));
    const filas = (await pagosDe(s.f)).filter((p) => p.estado === "approved");
    expect(filas).toHaveLength(2);
    expect(filas.filter((p) => p.revision !== undefined)).toHaveLength(1);
    expect(filas.find((p) => p.mpPaymentId === "ORD2")!.revision).toMatchObject({ codigo: "pago_duplicado" });
    expect(await avisosDueno(s.f)).toHaveLength(1);
  });

  it("a hold freed, its saldo taken by a new hold, then the first payment approved late → stays approved, in revision; the new payment is consumed without error", async () => {
    const s = await mesaDe10000();
    const a = await iniciar(s, { forma: "todo" });
    await lapso(s, a);
    const b = await iniciar(s, { forma: "todo" });
    await notificar(s.f, mp("ORD1", "approved", 1000000, a.row.externalReference));
    const tarde = (await pagosDe(s.f)).find((p) => p.mpPaymentId === "ORD1" && p.estado === "approved")!;
    expect(tarde.revision).toMatchObject({ codigo: "pago_duplicado" });
    expect(await holdDe(s.f, b.row.balanceHoldId!)).toMatchObject({ estado: "activa" });
    await notificar(s.f, mp("ORD2", "approved", 1000000, b.row.externalReference));
    expect(await pagoDe(s.f, b.pagoId)).toMatchObject({ estado: "approved" });
    expect(await holdDe(s.f, b.row.balanceHoldId!)).toMatchObject({ estado: "consumida" });
    expect(await cobrado(s)).toBe(2000000);
    const cuenta = await s.f.t.query(makeFunctionReference<"query", Args, { pagado: number }>("mesas:cuenta"), { qrId: s.qr3, token: s.token });
    expect(cuenta!.pagado).toBe(2000000);
    expect(await avisosDueno(s.f)).toHaveLength(1);
  });
});

describe("crearOrden never creates an orphan MP order for a freed hold", () => {
  it("a session payment whose hold is no longer active is not sent to Mercado Pago and stays created", async () => {
    const s = await mesaDe10000();
    const r = await pagar(s, { forma: "todo" });
    const p = (await pagoDe(s.f, r.pagoId))!;
    await s.f.t.run((ctx) => ctx.db.patch(p.balanceHoldId!, { estado: "liberada", resueltaEn: 1 }));
    await crearOrden(s.f, r.pagoId);
    expect(llamadas.filter((l) => l.method === "POST")).toHaveLength(0);
    expect(await pagoDe(s.f, r.pagoId)).toMatchObject({ estado: "created" });
    expect((await pagoDe(s.f, r.pagoId))!.mpOrderId).toBeUndefined();
  });
});

describe("regression (T1 advisories): a session row never behaves like an order payment", () => {
  it("(a) anchored to a mesa order it leaves pedidoCobradoDirecto and enProcesoDelPedido of that order unchanged", async () => {
    const s = await mesaDe10000();
    const orden = (await s.f.t.run((ctx) => ctx.db.get(s.orden)))!;
    const antes = await s.f.t.run(async (ctx) => ({ cobrado: await pedidoCobradoDirecto(ctx, orden), proceso: await enProcesoDelPedido(ctx, orden._id) }));
    const r = await iniciar(s, { forma: "todo" });
    const enCurso = await s.f.t.run(async (ctx) => ({ cobrado: await pedidoCobradoDirecto(ctx, orden), proceso: await enProcesoDelPedido(ctx, orden._id) }));
    expect(enCurso).toEqual(antes);
    await aprobar(s.f, r.row);
    const aprobado = await s.f.t.run(async (ctx) => ({ cobrado: await pedidoCobradoDirecto(ctx, orden), proceso: await enProcesoDelPedido(ctx, orden._id) }));
    expect(aprobado).toEqual(antes);
  });

  it("(c) onPagoAprobado and aplicarPago with a sessionId row leave the order untouched and announce nothing", async () => {
    const s = await mesaDe10000();
    const r = await iniciar(s, { forma: "todo" });
    const ordenAntes = await s.f.t.run((ctx) => ctx.db.get(s.orden));
    const resultado = await s.f.t.run((ctx) => onPagoAprobado(ctx, r.row));
    expect(resultado).toBeNull();
    expect(await s.f.t.run((ctx) => ctx.db.get(s.orden))).toEqual(ordenAntes);
    await aprobar(s.f, r.row);
    expect(await s.f.t.run((ctx) => ctx.db.get(s.orden))).toEqual(ordenAntes);
    expect(avisos.avisarPedidoNuevo).not.toHaveBeenCalled();
  });

  it("the anchor is always a mesa order of the session", async () => {
    const s = await mesaDe10000();
    await enviar(s.f, s.mesa3, [agua(s.c)]);
    const r = await pagar(s, { forma: "todo" });
    const p = (await pagoDe(s.f, r.pagoId))!;
    const o = (await s.f.t.run((ctx) => ctx.db.get(p.orderId)))!;
    expect(o.sessionId).toBe(s.sessionId);
    expect(o.estado).not.toBe("cancelado");
  });
});
