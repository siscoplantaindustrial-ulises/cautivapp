// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { VENCE_MESA_MS, VENCE_MS } from "./_lib/pagosOrden";
import { expectError, MSG as ACCESS_MSG, setup, type Fixture } from "./_test/access.fixture";
import { cartaDePrueba } from "./_test/orders.helper";

/**
 * pago-en-mesa T10 (S19, L15 L16, ADR-010, ADR-004): a pending Mercado Pago payment of the table can be
 * cancelled by the diner who started it or by the waiter, order of operations "Mercado Pago first" (a real
 * payment is never lost); one open payment per diner access; the table hold lives 15 minutes.
 */

type Args = Record<string, unknown>;
const mut = <R = unknown>(name: string) => makeFunctionReference<"mutation", Args, R>(name);
const qry = <R = unknown>(name: string) => makeFunctionReference<"query", Args, R>(name);
type Division = { partes: number; pagadas: number; enCurso: number; faltan: number };
type PagoMp = {
  _id: Id<"payments">;
  estado: string;
  monto: number;
  propina: number;
  total: number;
  creadoEn: number;
  checkoutUrl: string | null;
  falloPreferencia: boolean;
  cancelando: boolean;
  rechazo: string | null;
  comensal?: number;
};
type Estado = { saldo: number; disponible: number; reservado: number; enProceso: number; pagada: boolean; division: Division | null; pagosMp: PagoMp[]; pedidos: unknown[] };
type Inicio = { ok: true; pagoId: Id<"payments">; monto: number; propina: number; total: number } | { ok: false; motivo: "saldo_cambio"; monto: number; mensaje: string };
type Cancelacion = { pagoId: Id<"payments">; estado: string; yaCancelado: boolean; solicitada: boolean };
type Diner = { qrId: string; token: string };

const api = {
  crearMesas: mut<{ ids: Id<"tables">[] }>("salon:crearMesas"),
  abrir: mut<{ sessionId: Id<"tableSessions"> }>("mesas:abrir"),
  solicitar: mut<{ ok: true; token: string }>("mesas:solicitar"),
  aceptar: mut("mesas:aceptar"),
  enviar: mut<{ id: Id<"orders"> }>("comandas:enviar"),
  estado: qry<Estado | null>("pagosMesa:estado"),
  estadoDeMesa: qry<Estado | null>("pagosMesa:estadoDeMesa"),
  dividir: mut<Division>("pagosMesa:dividir"),
  pagar: mut<Inicio>("pagosMesa:pagar"),
  pedirPago: mut<Inicio>("pagosMesa:pedirPago"),
  cancelarMiPagoMp: mut<Cancelacion>("pagosMesa:cancelarMiPagoMp"),
  cancelarPagoMp: mut<Cancelacion>("pagosMesa:cancelarPagoMp"),
};

const MSG = {
  sinSaldo: "La mesa no tiene saldo disponible para pagar.",
  tienePedido: "Ya tenés un pedido de pago esperando al mozo. Cancelalo para pagar con Mercado Pago.",
  tieneMp: "Ya tenés un pago con Mercado Pago pendiente. Cancelalo para pedir otro.",
  cobrado: "Mercado Pago ya cobró este pago: no se puede cancelar. Se aplica a la mesa.",
  procesando: "El pago se está procesando en Mercado Pago. Esperá el resultado antes de cancelar.",
  ajeno: "Solo quien inició el pago puede cancelarlo: avisale al mozo.",
  noConfirmado: "No pudimos cancelar el pago en Mercado Pago. Probá de nuevo en unos minutos.",
  noDisponible: "Ese pago ya no está disponible.",
} as const;

const AHORA = Date.parse("2026-11-19T21:02:00-03:00");
// convex-test stamps each transaction at max(clock, last commit + 1ms): timestamps drift a few ms.
const aprox = (n: number) => expect.closeTo(n, -2);

/** A small Mercado Pago: orders with a status; cancel works only while `created`; `GET` reads the real state. */
type OrdenMp = { status: string; detail: string | null; monto: number; ref: string };
type Llamada = { url: string; method: string; body: Record<string, unknown> | null; idempotencyKey: string | null };
let llamadas: Llamada[];
let ordenes: Map<string, OrdenMp>;
let fallos: { cancelar?: number; consultar?: number };
const posts = (sufijo?: string) => llamadas.filter((l) => l.method === "POST" && (sufijo === undefined ? l.url.endsWith("/v1/orders") : l.url.endsWith(sufijo)));
const gets = () => llamadas.filter((l) => l.method === "GET");
const apiOrden = (id: string, o: OrdenMp) => ({
  id,
  status: o.status,
  status_detail: o.detail ?? undefined,
  total_amount: (o.monto / 100).toFixed(2),
  currency: "ARS",
  external_reference: o.ref,
  transactions: { payments: [{ id: `PAY${id}`, amount: (o.monto / 100).toFixed(2), status: o.status }] },
});
function stubMp() {
  llamadas = [];
  ordenes = new Map();
  fallos = {};
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      const method = init.method ?? "GET";
      const body = init.body ? (JSON.parse(init.body as string) as Record<string, unknown>) : null;
      llamadas.push({ url, method, body, idempotencyKey: (init.headers as Record<string, string>)["X-Idempotency-Key"] ?? null });
      if (method === "POST" && url.endsWith("/cancel")) {
        if (fallos.cancelar !== undefined) return new Response(null, { status: fallos.cancelar });
        const id = url.split("/").slice(-2)[0];
        const o = ordenes.get(id);
        if (o === undefined) return new Response(null, { status: 404 });
        if (o.status !== "created") return new Response(null, { status: 409 }); // already processed: not cancellable
        ordenes.set(id, { ...o, status: "canceled", detail: "canceled" });
        return Response.json(apiOrden(id, ordenes.get(id)!));
      }
      if (method === "POST") {
        const id = `ORD${ordenes.size + 1}`;
        ordenes.set(id, { status: "created", detail: null, monto: Math.round(Number(body!.total_amount) * 100), ref: String(body!.external_reference) });
        return Response.json({ id, checkout_url: `https://mp.test/checkout/${id}` });
      }
      if (fallos.consultar !== undefined) return new Response(null, { status: fallos.consultar });
      const id = url.split("/").pop()!;
      const o = ordenes.get(id);
      return o === undefined ? new Response(null, { status: 404 }) : Response.json(apiOrden(id, o));
    }),
  );
}
/** The customer pays at Mercado Pago: the order is processed there (our books do not know yet). */
const cobrarEnMp = (id: string) => ordenes.set(id, { ...ordenes.get(id)!, status: "processed", detail: "accredited" });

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

async function unirse(f: Fixture, qrId: string, sessionId: Id<"tableSessions">, dispositivo: string): Promise<Diner> {
  const { token } = await f.t.mutation(api.solicitar, { qrId, dispositivo });
  const acceso = await f.t.run(async (ctx) => (await ctx.db.query("tableAccesses").collect()).find((a) => a.sessionId === sessionId && a.dispositivo === dispositivo));
  await f.as("mozo").mutation(api.aceptar, { accesoId: acceso!._id });
  return { qrId, token };
}

let n = 0;
const clave = () => `cancelar-mp-${String(++n).padStart(6, "0")}-abcdefgh`;

/** Milanesa jugosa 8.500 + Agua 1.500 = $ 10.000 (1.000.000 centavos). Table 3: Ana and Beto; table 5: Otra. The owner can be notified. */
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
  await f.t.run((ctx) => ctx.db.insert("pushSubscriptions", { userId: f.users.dueno, endpoint: "https://fcm.googleapis.com/fcm/send/1", p256dh: "k", auth: "a", creadoEn: 0 }));
  const orden = (
    await f.as("mozo").mutation(api.enviar, {
      mesaId: ids[0],
      clave: `pmc-${String(++n).padStart(6, "0")}-abcdefgh`,
      items: [
        { productId: c.milanesa, opciones: [c.jugosa], cantidad: 1 },
        { productId: c.agua, opciones: [], cantidad: 1 },
      ],
    })
  ).id;
  return { f, c, mesa3: ids[0], sessionId, ana, beto, otra, orden };
}
type S = Awaited<ReturnType<typeof mesaDe10000>>;

type Forma = { forma?: "todo" | "partes" | "monto"; monto?: number; propina?: number; clave?: string };
const pagarRaw = (s: S, a: Forma = {}, d: Diner = s.ana) => s.f.t.mutation(api.pagar, { ...d, clave: clave(), forma: "todo", ...a });
async function pagar(s: S, a: Forma = {}, d: Diner = s.ana) {
  const r = await pagarRaw(s, a, d);
  if (!r.ok) throw new Error(`pagar falló: ${r.mensaje}`);
  return r;
}
const crearOrden = (f: Fixture, recordId: Id<"payments">) => f.t.action(internal.pagosOnline.crearOrden, { recordId });
const vencer = (f: Fixture, recordId: Id<"payments">) => f.t.action(internal.pagosOnline.vencer, { recordId });
const cancelarOrden = (f: Fixture, recordId: Id<"payments">) => f.t.action(internal.pagosOnline.cancelarOrden, { recordId });
/** Starts a payment and creates its Mercado Pago order (pending, with its checkout). */
async function iniciar(s: S, a: Forma = {}, d: Diner = s.ana) {
  const r = await pagar(s, a, d);
  await crearOrden(s.f, r.pagoId);
  return { ...r, row: (await pagoDe(s.f, r.pagoId))! };
}
const cancelarDiner = (s: S, pagoId: Id<"payments">, d: Diner = s.ana) => s.f.t.mutation(api.cancelarMiPagoMp, { ...d, pagoId });
const cancelarMozo = (s: S, pagoId: Id<"payments">, quien: "mozo" | "encargado" | "cocina" = "mozo") => s.f.as(quien).mutation(api.cancelarPagoMp, { pagoId });
const estado = async (s: S, d: Diner = s.ana) => (await s.f.t.query(api.estado, d))!;
const estadoMozo = async (s: S) => (await s.f.as("mozo").query(api.estadoDeMesa, { mesaId: s.mesa3 }))!;

const pagosDe = (f: Fixture) => f.t.run((ctx) => ctx.db.query("payments").collect());
const pagoDe = (f: Fixture, id: Id<"payments">) => f.t.run((ctx) => ctx.db.get(id));
const holdsDe = (f: Fixture) => f.t.run((ctx) => ctx.db.query("balanceHolds").collect());
const holdDe = (f: Fixture, id: Id<"balanceHolds">) => f.t.run((ctx) => ctx.db.get(id));
const sesionDe = (f: Fixture, id: Id<"tableSessions">) => f.t.run((ctx) => ctx.db.get(id));
const avisosDueno = (f: Fixture) => f.t.run(async (ctx) => (await ctx.db.query("notificationDeliveries").collect()).filter((d) => d.clave.startsWith("pago.")));
const programadas = (f: Fixture, nombre: string) =>
  f.t.run(async (ctx) => (await ctx.db.system.query("_scheduled_functions").collect()).filter((j) => j.name.endsWith(nombre)));

/** Applies an API result like a processed webhook (a signed event through `pagosProceso:aplicar`). */
async function notificar(f: Fixture, id: string, estadoMp: "approved", monto: number, ref: string | undefined) {
  const eventId = await f.t.run((ctx) =>
    ctx.db.insert("webhookEvents", { proveedor: "mercadopago", tipo: "order", recursoId: id, firmaValida: true, payload: "{}", estado: "recibido", intentos: 0, recibidoEn: 1 }),
  );
  await f.t.mutation(internal.pagosProceso.aplicar, {
    eventId,
    pago: { id, status: "processed", statusDetail: estadoMp === "approved" ? "accredited" : null, monto, moneda: "ARS", externalReference: ref ?? null, transaccionId: `PAY${id}` },
  });
}

const persistido = (f: Fixture) =>
  f.t.run(async (ctx) => ({
    holds: await ctx.db.query("balanceHolds").collect(),
    pagos: await ctx.db.query("payments").collect(),
    sesiones: await ctx.db.query("tableSessions").collect(),
    avisos: await ctx.db.query("notificationDeliveries").collect(),
    llamados: await ctx.db.query("waiterCalls").collect(),
  }));
/** A rejected call leaves the data as it was, calls nothing at Mercado Pago and schedules nothing. */
async function rechazado(f: Fixture, call: () => Promise<unknown>, code: string, message?: string) {
  const antes = await persistido(f);
  const llamadasAntes = llamadas.length;
  const jobsAntes = (await programadas(f, "cancelarOrden")).length;
  await expectError(call(), code, message);
  expect(await persistido(f)).toEqual(antes);
  expect(llamadas.length).toBe(llamadasAntes);
  expect((await programadas(f, "cancelarOrden")).length).toBe(jobsAntes);
}

describe("S19: the diner cancels its pending Mercado Pago payment (Mercado Pago first)", () => {
  it("asking is not enough: the payment stays pending, flagged 'cancelando', until Mercado Pago confirms; then hold released, saldo back", async () => {
    const s = await mesaDe10000();
    const r = await iniciar(s, { forma: "todo" });
    expect(await estado(s)).toMatchObject({ saldo: 0, reservado: 1000000 });
    const pedido = await cancelarDiner(s, r.pagoId);
    expect(pedido).toEqual({ pagoId: r.pagoId, estado: "pending", yaCancelado: false, solicitada: true });
    // Nothing moved yet and Mercado Pago was not called by the mutation (it only scheduled the action).
    expect(await pagoDe(s.f, r.pagoId)).toMatchObject({ estado: "pending" });
    expect(await holdDe(s.f, r.row.balanceHoldId!)).toMatchObject({ estado: "activa" });
    expect(posts("/cancel")).toHaveLength(0);
    expect((await estado(s)).pagosMp[0]).toMatchObject({ _id: r.pagoId, cancelando: true, rechazo: null });
    expect(await programadas(s.f, "cancelarOrden")).toHaveLength(1);

    await cancelarOrden(s.f, r.pagoId);
    expect(posts("/cancel")).toHaveLength(1);
    expect(posts("/cancel")[0]).toMatchObject({ url: "https://api.mercadopago.com/v1/orders/ORD1/cancel", body: null, idempotencyKey: `cancelar:${r.pagoId}` });
    expect(gets()).toHaveLength(1); // the order was read back before anything was applied
    expect(await pagoDe(s.f, r.pagoId)).toMatchObject({ estado: "cancelled", mpPaymentId: "ORD1" });
    expect(await holdDe(s.f, r.row.balanceHoldId!)).toMatchObject({ estado: "liberada" });
    expect(await estado(s)).toMatchObject({ saldo: 1000000, disponible: 1000000, reservado: 0, enProceso: 0, pagosMp: [] });
    expect((await pagosDe(s.f)).filter((p) => p.estado === "approved")).toEqual([]);
    expect(await avisosDueno(s.f)).toEqual([]);
  });

  it("an equal part is given back: the split keeps 'faltan 3' and the next part costs the same", async () => {
    const s = await mesaDe10000();
    await s.f.t.mutation(api.dividir, { ...s.ana, partes: 3 });
    const r = await iniciar(s, { forma: "partes" });
    expect((await estado(s)).division).toEqual({ partes: 3, pagadas: 0, enCurso: 1, faltan: 3 });
    await cancelarDiner(s, r.pagoId);
    await cancelarOrden(s.f, r.pagoId);
    expect((await estado(s)).division).toEqual({ partes: 3, pagadas: 0, enCurso: 0, faltan: 3 });
    expect((await sesionDe(s.f, s.sessionId))!.division).toEqual({ partes: 3, pagadas: 0 });
    const otra = await pagar(s, { forma: "partes" });
    expect(otra.monto).toBe(r.monto); // 333334 again
    expect(otra.pagoId).not.toBe(r.pagoId);
  });

  it("a payment whose Mercado Pago order was never created is cancelled at once, without calling Mercado Pago", async () => {
    const s = await mesaDe10000();
    const r = await pagar(s, { forma: "monto", monto: 400000 }); // stays `created`: crearOrden never ran
    const hold = (await pagoDe(s.f, r.pagoId))!.balanceHoldId!;
    const c = await cancelarDiner(s, r.pagoId);
    expect(c).toEqual({ pagoId: r.pagoId, estado: "cancelled", yaCancelado: false, solicitada: false });
    expect(await pagoDe(s.f, r.pagoId)).toMatchObject({ estado: "cancelled" });
    expect((await pagoDe(s.f, r.pagoId))!.mpOrderId).toBeUndefined();
    expect(await holdDe(s.f, hold)).toMatchObject({ estado: "liberada" });
    expect(await estado(s)).toMatchObject({ saldo: 1000000, reservado: 0, pagosMp: [] });
    expect(llamadas).toHaveLength(0);
    expect(await programadas(s.f, "cancelarOrden")).toHaveLength(0);
    // The queued creation of the order finds a closed payment and creates nothing.
    await crearOrden(s.f, r.pagoId);
    expect(llamadas).toHaveLength(0);
    expect(await pagoDe(s.f, r.pagoId)).toMatchObject({ estado: "cancelled" });
  });

  it("the payment walks only the closed transitions (created → pending → cancelled), never a direct jump", async () => {
    const { camino } = await import("./_lib/pagos");
    expect(camino("created", "cancelled")).toEqual(["pending", "cancelled"]);
    expect(camino("pending", "cancelled")).toEqual(["cancelled"]);
  });

  it("double cancel is idempotent: one action scheduled, one cancel at Mercado Pago, the second call reports 'yaCancelado'", async () => {
    const s = await mesaDe10000();
    const r = await iniciar(s, { forma: "todo" });
    await cancelarDiner(s, r.pagoId);
    await cancelarDiner(s, r.pagoId); // a double tap before Mercado Pago answers
    expect(await programadas(s.f, "cancelarOrden")).toHaveLength(1);
    await cancelarOrden(s.f, r.pagoId);
    await cancelarOrden(s.f, r.pagoId); // the action itself runs twice: the second finds it closed
    expect(posts("/cancel")).toHaveLength(1);
    const antes = await persistido(s.f);
    expect(await cancelarDiner(s, r.pagoId)).toEqual({ pagoId: r.pagoId, estado: "cancelled", yaCancelado: true, solicitada: false });
    expect(await cancelarMozo(s, r.pagoId)).toEqual({ pagoId: r.pagoId, estado: "cancelled", yaCancelado: true, solicitada: false });
    expect(await persistido(s.f)).toEqual(antes);
    expect(posts("/cancel")).toHaveLength(1);
    expect((await holdsDe(s.f)).filter((h) => h.estado === "liberada")).toHaveLength(1);
  });

  it("S19 rejected: Mercado Pago already charged it → the cancel is refused with the reason and the normal approval applies it", async () => {
    const s = await mesaDe10000();
    const r = await iniciar(s, { forma: "monto", monto: 400000 });
    cobrarEnMp("ORD1"); // the customer paid while the diner tapped cancel
    await cancelarDiner(s, r.pagoId);
    await cancelarOrden(s.f, r.pagoId);
    expect(posts("/cancel")).toHaveLength(1);
    expect(gets()).toHaveLength(1);
    // Ended approved through the normal path: hold consumed, saldo lowered, no revision, no new row.
    expect(await pagoDe(s.f, r.pagoId)).toMatchObject({ estado: "approved", mpPaymentId: "ORD1", cancelacion: { rechazo: MSG.cobrado } });
    expect((await pagoDe(s.f, r.pagoId))!.revision).toBeUndefined();
    expect(await holdDe(s.f, r.row.balanceHoldId!)).toMatchObject({ estado: "consumida" });
    expect(await estado(s)).toMatchObject({ saldo: 600000, reservado: 0, enProceso: 0, pagosMp: [] });
    expect(await pagosDe(s.f)).toHaveLength(1);
    expect(await avisosDueno(s.f)).toEqual([]);
    // Cancelling again is refused for good.
    await rechazado(s.f, () => cancelarDiner(s, r.pagoId), "CONFLICT", MSG.cobrado);
    await rechazado(s.f, () => cancelarMozo(s, r.pagoId), "CONFLICT", MSG.cobrado);
  });

  it("the rejection is visible to the diner while the payment is still open (Mercado Pago could not cancel and it is not charged)", async () => {
    const s = await mesaDe10000();
    const r = await iniciar(s, { forma: "todo" });
    fallos.cancelar = 500;
    await cancelarDiner(s, r.pagoId);
    await cancelarOrden(s.f, r.pagoId);
    // The real state was read (created): nothing is released, the diner is told, the payment is still payable.
    expect(await pagoDe(s.f, r.pagoId)).toMatchObject({ estado: "pending" });
    expect(await holdDe(s.f, r.row.balanceHoldId!)).toMatchObject({ estado: "activa" });
    const [p] = (await estado(s)).pagosMp;
    expect(p).toMatchObject({ _id: r.pagoId, cancelando: false, rechazo: MSG.noConfirmado, checkoutUrl: "https://mp.test/checkout/ORD1" });
    // Mercado Pago recovers: trying again works (the failed request does not block it).
    fallos = {};
    expect(await cancelarDiner(s, r.pagoId)).toMatchObject({ solicitada: true });
    await cancelarOrden(s.f, r.pagoId);
    expect(await pagoDe(s.f, r.pagoId)).toMatchObject({ estado: "cancelled" });
    expect(await estado(s)).toMatchObject({ saldo: 1000000, pagosMp: [] });
  });

  it("Mercado Pago does not answer at all (cancel and read fail) → nothing is released and the diner can try again (ADR-004)", async () => {
    const s = await mesaDe10000();
    const r = await iniciar(s, { forma: "todo" });
    fallos = { cancelar: 503, consultar: 503 };
    await cancelarDiner(s, r.pagoId);
    await cancelarOrden(s.f, r.pagoId);
    expect(await pagoDe(s.f, r.pagoId)).toMatchObject({ estado: "pending", cancelacion: { rechazo: MSG.noConfirmado } });
    expect(await holdDe(s.f, r.row.balanceHoldId!)).toMatchObject({ estado: "activa" });
    expect(await estado(s)).toMatchObject({ saldo: 0, reservado: 1000000 });
    expect(JSON.stringify(await pagosDe(s.f))).not.toContain("TEST-token");
  });

  it("a payment being processed is refused at once, nothing changes", async () => {
    const s = await mesaDe10000();
    const r = await iniciar(s, { forma: "todo" });
    ordenes.set("ORD1", { ...ordenes.get("ORD1")!, status: "processing", detail: "in_process" });
    await s.f.t.run((ctx) => ctx.db.patch(r.pagoId, { estado: "processing" }));
    await rechazado(s.f, () => cancelarDiner(s, r.pagoId), "CONFLICT", MSG.procesando);
    await rechazado(s.f, () => cancelarMozo(s, r.pagoId), "CONFLICT", MSG.procesando);
  });

  it("a payment already approved in our books is refused at once, nothing changes", async () => {
    const s = await mesaDe10000();
    const r = await iniciar(s, { forma: "todo" });
    await notificar(s.f, "ORD1", "approved", 1000000, r.row.externalReference);
    await rechazado(s.f, () => cancelarDiner(s, r.pagoId), "CONFLICT", MSG.cobrado);
    expect(await pagoDe(s.f, r.pagoId)).toMatchObject({ estado: "approved" });
  });

  it("a payment that already expired or was rejected is already over: nothing to cancel, nothing changes", async () => {
    const s = await mesaDe10000();
    const r = await iniciar(s, { forma: "todo" });
    ordenes.set("ORD1", { ...ordenes.get("ORD1")!, status: "canceled", detail: "expired" });
    vi.setSystemTime(r.row.venceEn! + 1000);
    await vencer(s.f, r.pagoId);
    expect(await pagoDe(s.f, r.pagoId)).toMatchObject({ estado: "expired" });
    const antes = await persistido(s.f);
    expect(await cancelarDiner(s, r.pagoId)).toEqual({ pagoId: r.pagoId, estado: "expired", yaCancelado: true, solicitada: false });
    expect(await persistido(s.f)).toEqual(antes);
  });
});

describe("S19: who may cancel", () => {
  it("another diner of the same table is FORBIDDEN; a diner of another table, or with a bad token, is NOT_FOUND; the data does not change", async () => {
    const s = await mesaDe10000();
    const r = await iniciar(s, { forma: "todo" });
    await rechazado(s.f, () => cancelarDiner(s, r.pagoId, s.beto), "FORBIDDEN", MSG.ajeno);
    await rechazado(s.f, () => cancelarDiner(s, r.pagoId, s.otra), "NOT_FOUND");
    await rechazado(s.f, () => cancelarDiner(s, r.pagoId, { qrId: s.ana.qrId, token: "token-falso" }), "NOT_FOUND");
    expect(await pagoDe(s.f, r.pagoId)).toMatchObject({ estado: "pending" });
    expect(await holdDe(s.f, r.row.balanceHoldId!)).toMatchObject({ estado: "activa" });
  });

  it("the waiter (payments.register) cancels it: Mercado Pago first, then released; the diner does not need to be there", async () => {
    const s = await mesaDe10000();
    const r = await iniciar(s, { forma: "monto", monto: 400000 });
    const c = await cancelarMozo(s, r.pagoId);
    expect(c).toEqual({ pagoId: r.pagoId, estado: "pending", yaCancelado: false, solicitada: true });
    expect(await pagoDe(s.f, r.pagoId)).toMatchObject({ estado: "pending" });
    await cancelarOrden(s.f, r.pagoId);
    expect(await pagoDe(s.f, r.pagoId)).toMatchObject({ estado: "cancelled" });
    expect(await holdDe(s.f, r.row.balanceHoldId!)).toMatchObject({ estado: "liberada" });
    expect(await estado(s)).toMatchObject({ saldo: 1000000, reservado: 0 });
    // The encargado too; cocina has no payments.register.
    const e = await iniciar(s, { forma: "todo" });
    await cancelarMozo(s, e.pagoId, "encargado");
    await cancelarOrden(s.f, e.pagoId);
    expect(await pagoDe(s.f, e.pagoId)).toMatchObject({ estado: "cancelled" });
  });

  it("cocina is FORBIDDEN and nothing changes; an id of an efectivo request or an unknown one is refused", async () => {
    const s = await mesaDe10000();
    const r = await iniciar(s, { forma: "monto", monto: 400000 });
    await rechazado(s.f, () => cancelarMozo(s, r.pagoId, "cocina"), "FORBIDDEN", ACCESS_MSG.noPermission);
    const pedido = await s.f.t.mutation(api.pedirPago, { ...s.beto, clave: clave(), medio: "efectivo", forma: "monto", monto: 300000 });
    if (!pedido.ok) throw new Error("pedirPago falló");
    // Efectivo / tarjeta requests have their own cancel (T7): this one refuses them, whoever asks.
    await rechazado(s.f, () => cancelarMozo(s, pedido.pagoId), "CONFLICT", MSG.noDisponible);
    await rechazado(s.f, () => cancelarDiner(s, pedido.pagoId, s.beto), "CONFLICT", MSG.noDisponible);
    expect(await pagoDe(s.f, pedido.pagoId)).toMatchObject({ estado: "pending", medio: "efectivo" });
  });
});

describe("S19: one open Mercado Pago payment per diner access", () => {
  it("tapping Pagar again returns the same payment (same pagoId, one hold, one Mercado Pago order), whatever the clave or the amount", async () => {
    const s = await mesaDe10000();
    const a = await iniciar(s, { forma: "monto", monto: 400000, propina: 40000 });
    const b = await pagar(s, { forma: "todo" }); // another clave, another forma
    const c = await pagar(s, { forma: "monto", monto: 100000 });
    expect(b.pagoId).toBe(a.pagoId);
    expect(c.pagoId).toBe(a.pagoId);
    expect(b).toMatchObject({ monto: 400000, propina: 40000, total: 440000 });
    await crearOrden(s.f, b.pagoId); // the scheduled creation finds it already pending: no second order
    expect(posts()).toHaveLength(1);
    expect(await pagosDe(s.f)).toHaveLength(1);
    expect(await holdsDe(s.f)).toHaveLength(1);
    expect(await estado(s)).toMatchObject({ saldo: 600000, reservado: 400000 });
    // The row remembers the access that started it.
    const acceso = await s.f.t.run(async (ctx) => (await ctx.db.query("tableAccesses").collect()).find((x) => x.dispositivo === "dispositivo-a-0001")!);
    expect((await pagoDe(s.f, a.pagoId))!.accesoId).toBe(acceso._id);
  });

  it("a payment still `created` is returned too (and a checkout that failed is retried, like take-away does)", async () => {
    const s = await mesaDe10000();
    const a = await pagar(s, { forma: "todo" });
    await s.f.t.run((ctx) => ctx.db.patch(a.pagoId, { falloPreferencia: "Mercado Pago respondió 503" }));
    const b = await pagar(s, { forma: "todo" });
    expect(b.pagoId).toBe(a.pagoId);
    expect((await pagoDe(s.f, a.pagoId))!.falloPreferencia).toBeUndefined();
    expect(await programadas(s.f, "crearOrden")).toHaveLength(2);
    expect(await holdsDe(s.f)).toHaveLength(1);
  });

  it("another diner of the table can still pay the rest; each has its own open payment", async () => {
    const s = await mesaDe10000();
    const a = await iniciar(s, { forma: "monto", monto: 400000 });
    const b = await iniciar(s, { forma: "todo" }, s.beto);
    expect(b.pagoId).not.toBe(a.pagoId);
    expect(b.monto).toBe(600000);
    expect(posts()).toHaveLength(2);
    expect((await estado(s)).pagosMp.map((p) => p._id)).toEqual([a.pagoId]); // only its own
    expect((await estado(s, s.beto)).pagosMp.map((p) => p._id)).toEqual([b.pagoId]);
    // Ana cancelling does not touch Beto's payment.
    await cancelarDiner(s, a.pagoId);
    await cancelarOrden(s.f, a.pagoId);
    expect(await pagoDe(s.f, b.pagoId)).toMatchObject({ estado: "pending" });
    expect(await estado(s)).toMatchObject({ saldo: 400000, reservado: 600000 });
  });

  it("after cancelling, the diner can start a new payment (a new one, with a new amount)", async () => {
    const s = await mesaDe10000();
    const a = await iniciar(s, { forma: "todo" });
    await cancelarDiner(s, a.pagoId);
    await cancelarOrden(s.f, a.pagoId);
    const b = await iniciar(s, { forma: "monto", monto: 250000 });
    expect(b.pagoId).not.toBe(a.pagoId);
    expect(b.monto).toBe(250000);
    expect(posts()).toHaveLength(2);
  });

  it("at most one open payment of any kind per access: a pending efectivo request blocks Pagar, an open Mercado Pago payment blocks the request", async () => {
    const s = await mesaDe10000();
    const pedido = await s.f.t.mutation(api.pedirPago, { ...s.ana, clave: clave(), medio: "efectivo", forma: "monto", monto: 300000 });
    expect(pedido.ok).toBe(true);
    await rechazado(s.f, () => pagarRaw(s, { forma: "todo" }), "CONFLICT", MSG.tienePedido);
    // Beto is not blocked by Ana's request.
    const b = await iniciar(s, { forma: "monto", monto: 200000 }, s.beto);
    await rechazado(s.f, () => s.f.t.mutation(api.pedirPago, { ...s.beto, clave: clave(), medio: "tarjeta", forma: "monto", monto: 100000 }), "CONFLICT", MSG.tieneMp);
    expect(await pagoDe(s.f, b.pagoId)).toMatchObject({ estado: "pending" });
  });
});

describe("S19 L16: the table hold lives 15 minutes; take-away and viandas keep 30; Mercado Pago is asked before anything is released", () => {
  it("VENCE_MESA_MS is 15 minutes and VENCE_MS (take-away / viandas) is untouched at 30", () => {
    expect(VENCE_MESA_MS).toBe(15 * 60_000);
    expect(VENCE_MS).toBe(30 * 60_000);
  });

  it("the payment, its hold and the Mercado Pago order all live 15 minutes", async () => {
    const s = await mesaDe10000();
    const r = await iniciar(s, { forma: "todo" });
    expect(r.row.venceEn).toEqual(aprox(AHORA + 15 * 60_000));
    expect((await holdDe(s.f, r.row.balanceHoldId!))!.venceEn).toEqual(aprox(AHORA + 15 * 60_000));
    expect(posts()[0].body).toMatchObject({ expiration_time: "PT15M" });
  });

  it("at 15 minutes it consults Mercado Pago first: still in process → the hold stays; confirmed lapsed → released", async () => {
    const s = await mesaDe10000();
    const a = await iniciar(s, { forma: "monto", monto: 400000 });
    const b = await iniciar(s, { forma: "monto", monto: 300000 }, s.beto);
    vi.setSystemTime(AHORA + 15 * 60_000 + 1000);
    ordenes.set("ORD1", { ...ordenes.get("ORD1")!, status: "processing", detail: "in_process" });
    ordenes.set("ORD2", { ...ordenes.get("ORD2")!, status: "canceled", detail: "expired" });
    await vencer(s.f, a.pagoId);
    await vencer(s.f, b.pagoId);
    expect(gets()).toHaveLength(2); // both asked Mercado Pago before deciding
    expect(await pagoDe(s.f, a.pagoId)).toMatchObject({ estado: "processing" });
    expect(await holdDe(s.f, a.row.balanceHoldId!)).toMatchObject({ estado: "activa" });
    expect(await pagoDe(s.f, b.pagoId)).toMatchObject({ estado: "expired" });
    expect(await holdDe(s.f, b.row.balanceHoldId!)).toMatchObject({ estado: "liberada" });
    expect(await estado(s)).toMatchObject({ saldo: 600000, reservado: 400000 });
  });

  it("at 14 minutes nothing is due yet: the diner can still follow with the checkout", async () => {
    const s = await mesaDe10000();
    const r = await iniciar(s, { forma: "todo" });
    vi.setSystemTime(AHORA + 14 * 60_000);
    expect((await estado(s)).pagosMp[0]).toMatchObject({ _id: r.pagoId, checkoutUrl: "https://mp.test/checkout/ORD1" });
    vi.setSystemTime(AHORA + 15 * 60_000 + 1000);
    expect((await estado(s)).pagosMp[0]).toMatchObject({ _id: r.pagoId, checkoutUrl: null }); // dead checkout: only "Cancelar"
  });
});

describe("S19 S7: a late approval after the cancel goes through the S7 path", () => {
  it("cancelled, then Mercado Pago reports it approved: accepted as an approved session row when the saldo covers it; no revision", async () => {
    const s = await mesaDe10000();
    const r = await iniciar(s, { forma: "monto", monto: 400000 });
    await cancelarDiner(s, r.pagoId);
    await cancelarOrden(s.f, r.pagoId);
    expect(await pagoDe(s.f, r.pagoId)).toMatchObject({ estado: "cancelled" });
    await notificar(s.f, "ORD1", "approved", 400000, r.row.externalReference);
    const aprobadas = (await pagosDe(s.f)).filter((p) => p.estado === "approved");
    expect(aprobadas).toHaveLength(1);
    expect(aprobadas[0]).toMatchObject({ sessionId: s.sessionId, monto: 400000, mpPaymentId: "ORD1", medio: "mercadopago" });
    expect(aprobadas[0].revision).toBeUndefined();
    expect(await estado(s)).toMatchObject({ saldo: 600000 });
    expect(await pagoDe(s.f, r.pagoId)).toMatchObject({ estado: "cancelled" }); // the cancelled row stays as it was
    expect(await avisosDueno(s.f)).toEqual([]);
  });

  it("cancelled, the saldo paid by someone else, then approved late: accepted but in revision, and the owner is told", async () => {
    const s = await mesaDe10000();
    const a = await iniciar(s, { forma: "todo" });
    await cancelarDiner(s, a.pagoId);
    await cancelarOrden(s.f, a.pagoId);
    const b = await iniciar(s, { forma: "todo" }, s.beto);
    await notificar(s.f, "ORD2", "approved", 1000000, b.row.externalReference);
    expect(await estado(s)).toMatchObject({ saldo: 0, pagada: true });
    await notificar(s.f, "ORD1", "approved", 1000000, a.row.externalReference);
    const tarde = (await pagosDe(s.f)).find((p) => p.mpPaymentId === "ORD1" && p.estado === "approved")!;
    expect(tarde.revision).toMatchObject({ codigo: "pago_duplicado", motivo: expect.stringMatching(/excedente.*ORD1/) });
    expect(await avisosDueno(s.f)).toHaveLength(1);
  });
});

describe("S19: what each screen reads", () => {
  it("the diner sees its own open payment with the checkout to continue; the waiter sees all of the table (who, when, amount)", async () => {
    const s = await mesaDe10000();
    const a = await iniciar(s, { forma: "monto", monto: 400000, propina: 40000 });
    vi.setSystemTime(AHORA + 60_000);
    const b = await iniciar(s, { forma: "monto", monto: 300000 }, s.beto);
    const propio = (await estado(s)).pagosMp;
    expect(propio).toEqual([
      { _id: a.pagoId, estado: "pending", monto: 400000, propina: 40000, total: 440000, creadoEn: aprox(AHORA), checkoutUrl: "https://mp.test/checkout/ORD1", falloPreferencia: false, cancelando: false, rechazo: null },
    ]);
    const mesa = (await estadoMozo(s)).pagosMp;
    expect(mesa.map((p) => [p._id, p.monto, p.comensal, p.checkoutUrl !== null])).toEqual([
      [a.pagoId, 400000, 1, true],
      [b.pagoId, 300000, 2, true],
    ]);
    expect(mesa[1].creadoEn).toBeGreaterThan(mesa[0].creadoEn);
    // Another table's diner sees none; the efectivo / tarjeta requests stay apart in `pedidos`.
    expect((await estado(s, s.otra)).pagosMp).toEqual([]);
    expect((await estadoMozo(s)).pedidos).toEqual([]);
  });

  it("a payment still `created` (no order yet) is listed without a checkout", async () => {
    const s = await mesaDe10000();
    const a = await pagar(s, { forma: "monto", monto: 400000 });
    expect((await estado(s)).pagosMp).toMatchObject([{ _id: a.pagoId, estado: "created", checkoutUrl: null, cancelando: false }]);
  });

  it("closed payments are not listed: cancelled, approved or expired", async () => {
    const s = await mesaDe10000();
    const a = await iniciar(s, { forma: "monto", monto: 400000 });
    await notificar(s.f, "ORD1", "approved", 400000, a.row.externalReference);
    expect((await estado(s)).pagosMp).toEqual([]);
    expect((await estadoMozo(s)).pagosMp).toEqual([]);
  });
});

describe("PRESERVE: the Mercado Pago table flow and the other payment kinds keep working", () => {
  it("a single payment, approved through the webhook, consumes its hold and leaves the table paid", async () => {
    const s = await mesaDe10000();
    const r = await iniciar(s, { forma: "todo", propina: 100000 });
    await notificar(s.f, "ORD1", "approved", 1100000, r.row.externalReference);
    expect(await pagoDe(s.f, r.pagoId)).toMatchObject({ estado: "approved" });
    expect(await holdDe(s.f, r.row.balanceHoldId!)).toMatchObject({ estado: "consumida" });
    expect(await estado(s)).toMatchObject({ saldo: 0, pagada: true });
  });

  it("the same client key is still idempotent", async () => {
    const s = await mesaDe10000();
    const key = clave();
    const a = await pagar(s, { clave: key });
    const b = await pagar(s, { clave: key });
    expect(b).toEqual(a);
    expect(await holdsDe(s.f)).toHaveLength(1);
  });

  it("rejected inputs still store nothing: a bad clave, a bad amount, a bad token", async () => {
    const s = await mesaDe10000();
    await rechazado(s.f, () => pagarRaw(s, { clave: "corta" }), "INVALID_INPUT", "La clave de pago no es válida.");
    await rechazado(s.f, () => pagarRaw(s, { forma: "monto", monto: 0 }), "INVALID_INPUT", "El monto tiene que ser mayor a cero.");
    await rechazado(s.f, () => pagarRaw(s, {}, { qrId: s.ana.qrId, token: "x" }), "NOT_FOUND");
  });
});
