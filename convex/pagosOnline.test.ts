// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { MENSAJES_PAGO_ONLINE, VENCE_MS } from "./_lib/pagosOrden";
import { PRIVACY_POLICY_VERSION } from "./_lib/privacy";
import { MENSAJES_VIANDAS } from "./_lib/viandas";
import { expectRejectedUnchanged, setup, type Fixture } from "./_test/access.fixture";
import { cartaDePrueba, getOrder, itemsOf } from "./_test/orders.helper";

// The "pedido nuevo" staff aviso: spied to see when an online order is announced.
vi.mock("./_lib/avisosPedido", async (original) => {
  const m = await original<typeof import("./_lib/avisosPedido")>();
  return { ...m, avisarPedidoNuevo: vi.fn(m.avisarPedidoNuevo) };
});
import * as avisos from "./_lib/avisosPedido";

const fn = {
  confirmar: makeFunctionReference<"mutation", Record<string, unknown>, { token: string }>("takeaway:confirmar"),
  guardarConfiguracion: makeFunctionReference<"mutation">("takeaway:guardarConfiguracion"),
  seguimiento: makeFunctionReference<"query">("takeaway:seguimiento"),
  cancelarPorCliente: makeFunctionReference<"mutation">("takeaway:cancelarPorCliente"),
  pagarOnline: makeFunctionReference<"mutation">("takeaway:pagarOnline"),
  pagarEnElLocal: makeFunctionReference<"mutation">("takeaway:pagarEnElLocal"),
  disponible: makeFunctionReference<"query">("pagosOnline:disponible"),
  colaCocina: makeFunctionReference<"query">("cocina:cola"),
  colaTakeAway: makeFunctionReference<"query">("takeawayPanel:cola"),
  aceptar: makeFunctionReference<"mutation">("takeawayPanel:aceptar"),
  atenderPedido: makeFunctionReference<"mutation">("orders:atenderPedido"),
  cancelarPedido: makeFunctionReference<"mutation">("orders:cancelar"),
  obtenerPedido: makeFunctionReference<"query">("orders:obtener"),
  agregarPlato: makeFunctionReference<"mutation">("viandasMenu:agregarPlato"),
  pedirVianda: makeFunctionReference<"mutation", Record<string, unknown>, { token: string }>("viandas:pedir"),
  cancelarVianda: makeFunctionReference<"mutation">("viandas:cancelar"),
  misPedidos: makeFunctionReference<"query">("viandas:misPedidos"),
  pagarViandaEnElLocal: makeFunctionReference<"mutation">("viandas:pagarEnElLocal"),
  listaViandas: makeFunctionReference<"query">("viandasPanel:lista"),
  ensureUser: makeFunctionReference<"mutation">("users:ensureUser"),
  register: makeFunctionReference<"mutation">("customers:register"),
};

/** Wall-clock time in Buenos Aires (UTC-3). 2026-11-19 is a Thursday (dia 4). */
const ar = (fechaHora: string) => Date.parse(`${fechaHora}:00-03:00`);
const AHORA = ar("2026-11-19T21:02");
const TOTAL = 2 * 900000 + 300000;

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
/** Mercado Pago stub (Orders API): `POST /v1/orders` answers `orden`; `GET /v1/orders/{id}` answers `consulta` (a number = HTTP status). */
function stubMp(x: { orden?: number | { id: string; checkout_url: string }; consulta?: number | Record<string, unknown> } = {}) {
  llamadas = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      llamadas.push({ url, method: init.method ?? "GET", body: init.body ? JSON.parse(init.body as string) : null });
      const crea = (init.method ?? "GET") === "POST";
      const r = crea ? (x.orden ?? { id: "ORDTST1", checkout_url: "https://mp.test/checkout/ORDTST1" }) : (x.consulta ?? ordenApi("ORDTST1", "created", null, TOTAL, "ref"));
      if (typeof r === "number") return new Response(null, { status: r });
      return Response.json(r);
    }),
  );
}

beforeEach(() => {
  // Full fake timers: scheduled functions run only when a test calls them.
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

async function abierto() {
  const f = await setup();
  const c = await cartaDePrueba(f);
  await f.as("dueno").mutation(fn.guardarConfiguracion, {
    horario: [{ dia: 4, desde: "20:00", hasta: "00:30" }],
    preparacionMinutos: 20,
    anticipacionMinutos: 20,
  });
  const pedido = (extra: Record<string, unknown> = {}) => ({
    items: [
      { productId: c.milanesa, opciones: [c.jugosa, c.queso], cantidad: 2, notas: "sin sal" },
      { productId: c.flan, opciones: [], cantidad: 1 },
    ],
    nombre: "Ana Pérez",
    telefono: "11 1234-5678",
    retiro: { tipo: "lo_antes_posible" },
    ...extra,
  });
  return { f, pedido };
}

const ordenDe = async (f: Fixture, token: string) =>
  (await f.t.run((ctx) => ctx.db.query("orders").withIndex("by_takeaway_token", (q) => q.eq("takeAway.token", token)).unique()))!;
const intentos = (f: Fixture, orderId: Id<"orders">) =>
  f.t.run((ctx) => ctx.db.query("payments").withIndex("by_order", (q) => q.eq("orderId", orderId)).collect());
const pagosTodos = (f: Fixture) => f.t.run((ctx) => ctx.db.query("payments").collect());
const crearOrden = (f: Fixture, recordId: Id<"payments">) => f.t.action(internal.pagosOnline.crearOrden, { recordId });
const vencer = (f: Fixture, recordId: Id<"payments">) => f.t.action(internal.pagosOnline.vencer, { recordId });
/** A Mercado Pago order as the processor reads it from the API (already verified by T3's processor). */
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
/** Applies an API result like a processed webhook (T3's `aplicar`, through a signed event). */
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
/** An online take-away order with its attempt already `pending`. */
async function pendiente() {
  const { f, pedido } = await abierto();
  const { token } = await f.t.mutation(fn.confirmar, pedido({ pago: "online" }));
  const order = await ordenDe(f, token);
  const [intento] = await intentos(f, order._id);
  await crearOrden(f, intento._id);
  return { f, pedido, token, order, intento: (await f.t.run((ctx) => ctx.db.get(intento._id)))! };
}
const enCola = async (f: Fixture, orderId: Id<"orders">) => {
  const cocina = await f.as("dueno").query(fn.colaCocina, {});
  const panel = await f.as("dueno").query(fn.colaTakeAway, {});
  return {
    cocina: cocina.pedidos.some((p: { _id: string }) => p._id === orderId),
    panel: [...panel.pendiente, ...panel.aceptado].some((p: { _id: string }) => p._id === orderId),
  };
};

describe("S10: online payment is offered only with credentials", () => {
  it("disponible needs MP_ACCESS_TOKEN and SITE_URL", async () => {
    const { f } = await abierto();
    expect(await f.t.query(fn.disponible, {})).toBe(true);
    vi.stubEnv("SITE_URL", "");
    expect(await f.t.query(fn.disponible, {})).toBe(false);
  });

  it("an online order without credentials is rejected and nothing is stored", async () => {
    const { f, pedido } = await abierto();
    vi.stubEnv("MP_ACCESS_TOKEN", "");
    await expectRejectedUnchanged(f, () => f.t.mutation(fn.confirmar, pedido({ pago: "online" })), "CONFLICT", MENSAJES_PAGO_ONLINE.noDisponible);
  });
});

describe("S3 S9: an online take-away order", () => {
  it("waits out of every staff view with one created attempt for the server-side total, and no aviso", async () => {
    const { f, pedido } = await abierto();
    const otro = await f.t.mutation(fn.confirmar, pedido({ telefono: "11 2222-3333" }));
    vi.mocked(avisos.avisarPedidoNuevo).mockClear();
    const { token } = await f.t.mutation(fn.confirmar, pedido({ pago: "online" }));
    const order = await ordenDe(f, token);
    expect(order).toMatchObject({ estado: "pendiente", takeAway: { pago: "online" } });
    expect(order.takeAway!.pagoAprobadoEn).toBeUndefined();
    const [intento, ...resto] = await intentos(f, order._id);
    expect(resto).toEqual([]);
    expect(intento).toMatchObject({ monto: TOTAL, moneda: "ARS", medio: "mercadopago", estado: "created" });
    expect(intento.idempotencyKey).toMatch(/^[0-9a-f]{32}$/);
    expect(intento.externalReference).toMatch(/^[0-9a-f]{32}$/);
    expect(intento.externalReference).not.toBe(intento.idempotencyKey);
    expect(avisos.avisarPedidoNuevo).not.toHaveBeenCalled();
    expect(await enCola(f, order._id)).toEqual({ cocina: false, panel: false });
    // Not counted as "ahead" of another customer either.
    const tercero = await f.t.mutation(fn.confirmar, pedido({ telefono: "11 4444-5555" }));
    expect((await f.t.query(fn.seguimiento, { token: tercero.token })).pedidosAntes).toBe(1);
    expect(otro.token).not.toBe(token);
    // The staff cannot read or act on it by id either.
    const dueno = f.as("dueno");
    for (const llamar of [
      () => dueno.mutation(fn.aceptar, { orderId: order._id }),
      () => dueno.mutation(fn.atenderPedido, { orderId: order._id, estado: "aceptado" }),
      () => dueno.mutation(fn.cancelarPedido, { orderId: order._id, motivo: "x" }),
    ]) {
      await expectRejectedUnchanged(f, llamar, "CONFLICT", MENSAJES_PAGO_ONLINE.esperandoPago);
    }
    await expect(dueno.query(fn.obtenerPedido, { orderId: order._id })).rejects.toThrow();
  });

  it("the order carries the attempt amount, reference, key and the tracking page; the attempt becomes pending", async () => {
    const { f, token, intento } = await pendiente();
    expect(llamadas).toHaveLength(1);
    const [orden] = llamadas;
    expect(orden.method).toBe("POST");
    expect(orden.url).toBe("https://api.mercadopago.com/v1/orders");
    expect(orden.body).toMatchObject({
      type: "online",
      processing_mode: "manual",
      total_amount: "21000.00",
      external_reference: intento.externalReference,
      expiration_time: "PT30M",
      items: [{ unit_price: "21000.00", quantity: 1 }],
      config: { online: { success_url: `https://bar.test/take-away/pedido/${token}`, auto_return: "approved" } },
    });
    expect(intento).toMatchObject({ estado: "pending", mpOrderId: "ORDTST1", checkoutUrl: "https://mp.test/checkout/ORDTST1" });
    expect(intento.mpPaymentId).toBeUndefined();
    expect(intento.venceEn! - Date.now()).toBeGreaterThan(VENCE_MS - 1000);
    expect(intento.venceEn! - Date.now()).toBeLessThanOrEqual(VENCE_MS);
    const s = await f.t.query(fn.seguimiento, { token });
    expect(s.pago).toBe("online");
    expect(s.pagoOnline).toEqual({
      aprobado: false,
      intento: { estado: "pending", checkoutUrl: "https://mp.test/checkout/ORDTST1", falloPreferencia: false },
    });
    expect(JSON.stringify(s)).not.toContain(intento.externalReference!);
    expect(JSON.stringify(s)).not.toContain(intento.idempotencyKey);
  });

  it("pago-en-mesa T10 (L16): take-away and viandas keep their 30 minutes (the 15 of the tables never reach them)", async () => {
    const { intento } = await pendiente();
    expect(VENCE_MS).toBe(30 * 60_000);
    expect(intento.venceEn).toBeCloseTo(AHORA + 30 * 60_000, -2);
    const orden = llamadas.find((l) => l.method === "POST");
    expect(orden?.body).toMatchObject({ expiration_time: "PT30M" });
  });

  it("S8: Mercado Pago failing leaves the attempt created with the reason; paying again retries it", async () => {
    const { f, pedido } = await abierto();
    stubMp({ orden: 503 });
    const { token } = await f.t.mutation(fn.confirmar, pedido({ pago: "online" }));
    const order = await ordenDe(f, token);
    const [intento] = await intentos(f, order._id);
    await crearOrden(f, intento._id);
    const [fallido] = await intentos(f, order._id);
    expect(fallido.estado).toBe("created");
    expect(fallido.falloPreferencia).toContain("503");
    expect(JSON.stringify(fallido)).not.toContain("TEST-token");
    expect((await f.t.query(fn.seguimiento, { token })).pagoOnline.intento).toEqual({ estado: "created", checkoutUrl: null, falloPreferencia: true });
    await f.t.mutation(fn.pagarOnline, { token });
    const [reintento, ...otros] = await intentos(f, order._id);
    expect(otros).toEqual([]);
    expect(reintento._id).toBe(intento._id);
    expect(reintento.falloPreferencia).toBeUndefined();
    stubMp();
    await crearOrden(f, intento._id);
    expect((await intentos(f, order._id))[0].estado).toBe("pending");
  });

  it("paying again reuses an open pending attempt (one open attempt per order)", async () => {
    const { f, token, order } = await pendiente();
    await f.t.mutation(fn.pagarOnline, { token });
    expect(await intentos(f, order._id)).toHaveLength(1);
  });

  it("R1: an approval verified with the API releases the order into the queue and announces it once", async () => {
    const { f, order, intento } = await pendiente();
    await notificar(f, mp("901", "approved", TOTAL, intento.externalReference!));
    const pagado = await getOrder(f, order._id);
    expect(pagado!.takeAway!.pagoAprobadoEn).toBeTypeOf("number");
    expect((await intentos(f, order._id))[0]).toMatchObject({ estado: "approved", mpPaymentId: "901" });
    expect(avisos.avisarPedidoNuevo).toHaveBeenCalledTimes(1);
    expect(await enCola(f, order._id)).toEqual({ cocina: true, panel: true });
    // R3: the same approval again changes nothing.
    await notificar(f, mp("901", "approved", TOTAL, intento.externalReference!));
    expect(avisos.avisarPedidoNuevo).toHaveBeenCalledTimes(1);
  });

  it("R5: a rejected payment keeps the order waiting; the customer can open a new attempt", async () => {
    const { f, token, order, intento } = await pendiente();
    await notificar(f, mp("902", "rejected", TOTAL, intento.externalReference!));
    expect(await enCola(f, order._id)).toEqual({ cocina: false, panel: false });
    expect((await f.t.query(fn.seguimiento, { token })).pagoOnline.intento.estado).toBe("rejected");
    await f.t.mutation(fn.pagarOnline, { token });
    const todos = await intentos(f, order._id);
    expect(todos.map((p) => p.estado).sort()).toEqual(["created", "rejected"]);
  });

  it("a second approval on another attempt of a paid order is flagged as a duplicate payment", async () => {
    const { f, token, order, intento } = await pendiente();
    await notificar(f, mp("903", "rejected", TOTAL, intento.externalReference!));
    await f.t.mutation(fn.pagarOnline, { token });
    const nuevo = (await intentos(f, order._id)).find((p) => p.estado === "created")!;
    await crearOrden(f, nuevo._id);
    // The first checkout is paid after all (another MP payment on the rejected attempt): released.
    await notificar(f, mp("904", "approved", TOTAL, intento.externalReference!));
    expect((await getOrder(f, order._id))!.takeAway!.pagoAprobadoEn).toBeTypeOf("number");
    // The other open attempt was cancelled, so its approval is flagged, never silently kept.
    expect((await f.t.run((ctx) => ctx.db.get(nuevo._id)))!.estado).toBe("cancelled");
    await notificar(f, mp("905", "approved", TOTAL, nuevo.externalReference!));
    const aparte = (await pagosTodos(f)).find((p) => p.mpPaymentId === "905")!;
    expect(aparte.estado).toBe("approved");
    expect(aparte.revision?.motivo).toContain("905");
    expect(avisos.avisarPedidoNuevo).toHaveBeenCalledTimes(1);
  });
});

describe("S9: expiry asks Mercado Pago first (by order id)", () => {
  it("nothing paid by venceEn → attempt expired, order cancelled with motivo, items voided", async () => {
    const { f, token, order, intento } = await pendiente();
    vi.setSystemTime(intento.venceEn! + 1);
    stubMp({ consulta: ordenApi("ORDTST1", "canceled", "expired", TOTAL, intento.externalReference) });
    llamadas.length = 0;
    await vencer(f, intento._id);
    expect(llamadas).toHaveLength(1);
    expect(llamadas[0]).toMatchObject({ url: "https://api.mercadopago.com/v1/orders/ORDTST1", method: "GET" });
    expect((await intentos(f, order._id))[0].estado).toBe("expired");
    const cancelado = (await getOrder(f, order._id))!;
    expect(cancelado).toMatchObject({ estado: "cancelado", motivoCancelacion: MENSAJES_PAGO_ONLINE.vencido });
    expect((await itemsOf(f, order._id)).every((i) => i.anulado && i.motivoAnulacion === MENSAJES_PAGO_ONLINE.vencido)).toBe(true);
    expect((await f.t.query(fn.seguimiento, { token })).estado).toBe("cancelado");
  });

  it("a payment approved before venceEn but not notified is applied: the order is released, not cancelled", async () => {
    const { f, order, intento } = await pendiente();
    vi.setSystemTime(intento.venceEn! + 1);
    stubMp({ consulta: ordenApi("ORDTST1", "processed", "accredited", TOTAL, intento.externalReference) });
    await vencer(f, intento._id);
    expect((await intentos(f, order._id))[0]).toMatchObject({ estado: "approved", mpPaymentId: "ORDTST1", mpOrderId: "ORDTST1", mpTransaccionId: "PAYORDTST1" });
    expect((await getOrder(f, order._id))!.estado).toBe("pendiente");
    expect(await enCola(f, order._id)).toEqual({ cocina: true, panel: true });
  });

  it("the API failing changes nothing; before venceEn or while processing nothing expires", async () => {
    const { f, order, intento } = await pendiente();
    stubMp({ consulta: ordenApi("ORDTST1", "created", null, TOTAL, intento.externalReference) });
    await vencer(f, intento._id);
    expect((await intentos(f, order._id))[0].estado).toBe("pending");
    vi.setSystemTime(intento.venceEn! + 1);
    stubMp({ consulta: 503 });
    await vencer(f, intento._id);
    expect((await intentos(f, order._id))[0].estado).toBe("pending");
    expect((await getOrder(f, order._id))!.estado).toBe("pendiente");
    stubMp({ consulta: ordenApi("ORDTST1", "processing", "in_process", TOTAL, intento.externalReference) });
    await vencer(f, intento._id);
    expect((await intentos(f, order._id))[0].estado).toBe("processing");
    expect((await getOrder(f, order._id))!.estado).toBe("pendiente");
  });

  it("Mercado Pago reporting its order lapsed (webhook before our clock) expires the attempt and cancels the waiting order", async () => {
    const { f, order, intento } = await pendiente();
    await notificar(f, mp("ORDTST1", "expired", TOTAL, intento.externalReference));
    expect((await intentos(f, order._id))[0]).toMatchObject({ estado: "expired", mpPaymentId: "ORDTST1" });
    expect((await intentos(f, order._id))[0].revision).toBeUndefined();
    expect(await getOrder(f, order._id)).toMatchObject({ estado: "cancelado", motivoCancelacion: MENSAJES_PAGO_ONLINE.vencido });
  });

  it("an attempt with no mpOrderId has nothing to ask: vencer calls no API and changes nothing", async () => {
    const { f, order, intento } = await pendiente();
    await f.t.run((ctx) => ctx.db.patch(intento._id, { mpOrderId: undefined }));
    const antes = await f.t.run((ctx) => ctx.db.get(intento._id));
    vi.setSystemTime(intento.venceEn! + 1);
    llamadas.length = 0;
    await vencer(f, intento._id);
    expect(llamadas).toEqual([]);
    expect(await f.t.run((ctx) => ctx.db.get(intento._id))).toEqual(antes);
    expect((await getOrder(f, order._id))!.estado).toBe("pendiente");
  });

  it("a late approval of an expired attempt becomes its own row in revision (the owner refunds)", async () => {
    const { f, order, intento } = await pendiente();
    vi.setSystemTime(intento.venceEn! + 1);
    stubMp({ consulta: ordenApi("ORDTST1", "canceled", "expired", TOTAL, intento.externalReference) });
    await vencer(f, intento._id);
    await notificar(f, mp("908", "approved", TOTAL, intento.externalReference!));
    const aparte = (await pagosTodos(f)).find((p) => p.mpPaymentId === "908")!;
    expect(aparte).toMatchObject({ estado: "approved", orderId: order._id });
    expect(aparte.revision?.motivo).toContain("aprobado sobre un intento cerrado");
    expect((await getOrder(f, order._id))!.estado).toBe("cancelado");
  });
});

describe("S8 L11 (e): the customer's choices", () => {
  it("pagar en el local: pending attempt cancelled, order enters the queue now and is announced", async () => {
    const { f, token, order } = await pendiente();
    await f.t.mutation(fn.pagarEnElLocal, { token });
    expect((await getOrder(f, order._id))!.takeAway!.pago).toBe("al_retirar");
    expect((await intentos(f, order._id))[0].estado).toBe("cancelled");
    expect(avisos.avisarPedidoNuevo).toHaveBeenCalledTimes(1);
    expect(await enCola(f, order._id)).toEqual({ cocina: true, panel: true });
    expect((await f.t.query(fn.seguimiento, { token })).pagoOnline).toBeNull();
  });

  it("pagar en el local is refused while a payment is processing, and for an order that does not wait", async () => {
    const { f, token, intento } = await pendiente();
    await notificar(f, mp("909", "in_process", TOTAL, intento.externalReference!));
    await expectRejectedUnchanged(f, () => f.t.mutation(fn.pagarEnElLocal, { token }), "CONFLICT", MENSAJES_PAGO_ONLINE.procesando);
    await notificar(f, mp("909", "approved", TOTAL, intento.externalReference!));
    await expectRejectedUnchanged(f, () => f.t.mutation(fn.pagarEnElLocal, { token }), "CONFLICT", MENSAJES_PAGO_ONLINE.noEspera);
  });

  it("an unpaid online order cancels as usual and cancels its pending attempt", async () => {
    const { f, token, order } = await pendiente();
    await f.t.mutation(fn.cancelarPorCliente, { token });
    expect((await getOrder(f, order._id))!.estado).toBe("cancelado");
    expect((await intentos(f, order._id))[0].estado).toBe("cancelled");
  });

  it("S15: the customer cannot cancel while a payment is processing; once it settles the rules apply again", async () => {
    const { f, token, intento } = await pendiente();
    await notificar(f, mp("920", "in_process", TOTAL, intento.externalReference!));
    await expectRejectedUnchanged(f, () => f.t.mutation(fn.cancelarPorCliente, { token }), "CONFLICT", MENSAJES_PAGO_ONLINE.procesandoCancelar);
    expect(MENSAJES_PAGO_ONLINE.procesandoCancelar).toBe("Tu pago se está procesando. Esperá el resultado antes de cancelar.");
    expect(MENSAJES_PAGO_ONLINE.procesando).toBe("Tu pago se está procesando. Esperá el resultado antes de cambiar el medio de pago.");
    await notificar(f, mp("920", "approved", TOTAL, intento.externalReference!));
    await expectRejectedUnchanged(f, () => f.t.mutation(fn.cancelarPorCliente, { token }), "CONFLICT", MENSAJES_PAGO_ONLINE.yaPagado);
  });

  it("a paid online order cannot be cancelled by the customer", async () => {
    const { f, token, intento } = await pendiente();
    await notificar(f, mp("910", "approved", TOTAL, intento.externalReference!));
    await expectRejectedUnchanged(f, () => f.t.mutation(fn.cancelarPorCliente, { token }), "CONFLICT", MENSAJES_PAGO_ONLINE.yaPagado);
  });
});

describe("S9: online vianda orders", () => {
  const HOY = "2026-11-20";
  async function vianda() {
    vi.setSystemTime(ar(`${HOY}T09:00`));
    const f = await setup();
    const platoId: Id<"viandaPlatos"> = await f.as("dueno").mutation(fn.agregarPlato, {
      fecha: HOY,
      nombre: "Milanesa",
      precio: 850000,
      cupo: 8,
      guarniciones: [],
    });
    const ana = f.asIdentity("ana", { email: "ana@cliente.com", emailVerified: true, name: "ana" });
    await ana.mutation(fn.ensureUser, {});
    await ana.mutation(fn.register, { nombre: "Ana Pérez", politicaVersion: PRIVACY_POLICY_VERSION, telefono: "+54 11 5555-1234" });
    const { token } = await ana.mutation(fn.pedirVianda, { platoId, cantidad: 2, pago: "online" });
    const order = (await f.t.run((ctx) => ctx.db.query("orders").withIndex("by_vianda_token", (q) => q.eq("vianda.token", token)).unique()))!;
    const [intento] = await intentos(f, order._id);
    await crearOrden(f, intento._id);
    const plato = () => f.t.run((ctx) => ctx.db.get(platoId)) as Promise<Doc<"viandaPlatos">>;
    return { f, ana, token, order, plato, intento: (await f.t.run((ctx) => ctx.db.get(intento._id)))! };
  }
  const enPanel = async (f: Fixture, id: Id<"orders">) =>
    (await f.as("dueno").query(fn.listaViandas, { fecha: HOY })).pedidos.some((p: { _id: string }) => p._id === id);

  it("holds the cupo, waits out of the panel, and is released by its approval", async () => {
    const { f, ana, token, order, plato, intento } = await vianda();
    expect(intento).toMatchObject({ monto: 1700000, estado: "pending" });
    expect(llamadas[0].body).toMatchObject({ total_amount: "17000.00", config: { online: { success_url: "https://bar.test/viandas" } } });
    expect((await plato()).reservados).toBe(2);
    expect(await enPanel(f, order._id)).toBe(false);
    const [mio] = await ana.query(fn.misPedidos, {});
    expect(mio).toMatchObject({ token, pago: "online", pagoOnline: { aprobado: false, intento: { estado: "pending" } } });
    await notificar(f, mp("911", "approved", 1700000, intento.externalReference!));
    expect(await enPanel(f, order._id)).toBe(true);
    const [pagado] = await ana.query(fn.misPedidos, {});
    expect(pagado).toMatchObject({ cancelable: false, pagoOnline: { aprobado: true } });
    await expectRejectedUnchanged(f, () => ana.mutation(fn.cancelarVianda, { token }), "CONFLICT", MENSAJES_PAGO_ONLINE.yaPagado);
  });

  it("S15: a processing payment blocks the customer cancel and keeps the cupo", async () => {
    const { f, ana, token, plato, intento } = await vianda();
    await notificar(f, mp("921", "in_process", 1700000, intento.externalReference!));
    await expectRejectedUnchanged(f, () => ana.mutation(fn.cancelarVianda, { token }), "CONFLICT", MENSAJES_PAGO_ONLINE.procesandoCancelar);
    expect((await plato()).reservados).toBe(2);
  });

  it("S15: a vianda with a pending (not processing) attempt still cancels and frees its cupo", async () => {
    const { f, ana, token, order, plato } = await vianda();
    await ana.mutation(fn.cancelarVianda, { token });
    expect((await getOrder(f, order._id))!.estado).toBe("cancelado");
    expect((await plato()).reservados).toBe(0);
  });

  it("expiry cancels it and frees its cupo", async () => {
    const { f, order, plato, intento } = await vianda();
    vi.setSystemTime(intento.venceEn! + 1);
    stubMp({ consulta: ordenApi("ORDTST1", "canceled", "expired", 1700000, intento.externalReference) });
    await vencer(f, intento._id);
    expect((await getOrder(f, order._id))).toMatchObject({ estado: "cancelado", motivoCancelacion: MENSAJES_PAGO_ONLINE.vencido });
    expect((await plato()).reservados).toBe(0);
  });

  it("cancelling an unpaid online vianda frees the cupo and cancels the attempt; pagar en el local shows it", async () => {
    const { f, ana, token, order, plato } = await vianda();
    await ana.mutation(fn.pagarViandaEnElLocal, { token });
    expect(await enPanel(f, order._id)).toBe(true);
    expect((await intentos(f, order._id))[0].estado).toBe("cancelled");
    await ana.mutation(fn.cancelarVianda, { token });
    expect((await getOrder(f, order._id))).toMatchObject({ estado: "cancelado", motivoCancelacion: MENSAJES_VIANDAS.motivoCliente });
    expect((await plato()).reservados).toBe(0);
  });
});
