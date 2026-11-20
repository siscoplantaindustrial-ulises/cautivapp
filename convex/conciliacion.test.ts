// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { CONCILIACION } from "./_lib/conciliacion";
import { MENSAJES_PAGO_ONLINE, VENCE_MS } from "./_lib/pagosOrden";
import { PRIVACY_POLICY_VERSION } from "./_lib/privacy";
import { setup, type Fixture } from "./_test/access.fixture";
import { cartaDePrueba, getOrder, itemsOf, pedidos } from "./_test/orders.helper";
import crons from "./crons";

const MIN = 60_000;
const ar = (fechaHora: string) => Date.parse(`${fechaHora}:00-03:00`);
const AHORA = ar("2026-11-19T21:02");
const TOTAL = 2 * 900000 + 300000;

const fn = {
  confirmar: makeFunctionReference<"mutation", Record<string, unknown>, { token: string }>("takeaway:confirmar"),
  guardarConfiguracion: makeFunctionReference<"mutation">("takeaway:guardarConfiguracion"),
  pagarEnElLocal: makeFunctionReference<"mutation">("takeaway:pagarEnElLocal"),
  agregarPlato: makeFunctionReference<"mutation">("viandasMenu:agregarPlato"),
  pedirVianda: makeFunctionReference<"mutation", Record<string, unknown>, { token: string }>("viandas:pedir"),
  ensureUser: makeFunctionReference<"mutation">("users:ensureUser"),
  register: makeFunctionReference<"mutation">("customers:register"),
};

let llamadas: string[];
/** Mercado Pago stub (Orders API): order lookups answer `pago` (a number = HTTP status, "red" = network failure). */
function stubMp(pago: Record<string, unknown> | number | "red" = {}) {
  llamadas = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      llamadas.push(url);
      if (pago === "red") throw new TypeError("fetch failed");
      if (typeof pago === "number") return new Response(null, { status: pago });
      return Response.json(pago);
    }),
  );
}

beforeEach(() => {
  vi.useFakeTimers(); // scheduled functions run only when a test calls them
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

type Programada = { _id: string; name: string; recordId: string };
const programadas = async (f: Fixture): Promise<Programada[]> =>
  (await f.t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect())).map((s) => ({
    _id: s._id as string,
    name: s.name.replace(/^.*?(\w+:\w+)$/, "$1"),
    recordId: (s.args[0] as { recordId?: string } | undefined)?.recordId ?? "",
  }));

/** Runs the entry point once and returns what it newly scheduled (record ids by function, sorted). */
async function conciliar(f: Fixture) {
  const antes = new Set((await programadas(f)).map((s) => s._id));
  const resumen = await f.t.mutation(internal.conciliacion.conciliar, {});
  const nuevas = (await programadas(f)).filter((s) => !antes.has(s._id));
  const por = (name: string) => nuevas.filter((s) => s.name === name).map((s) => s.recordId).sort();
  return { resumen, nuevas, por };
}
const ids = (...xs: string[]) => [...xs].sort();

const evento = (f: Fixture, x: Partial<Doc<"webhookEvents">> & { estado: Doc<"webhookEvents">["estado"] }) =>
  f.t.run((ctx) =>
    ctx.db.insert("webhookEvents", {
      proveedor: "mercadopago",
      tipo: "order",
      recursoId: "555",
      firmaValida: true,
      payload: "{}",
      intentos: 0,
      recibidoEn: AHORA - 60 * MIN,
      ...x,
    }),
  );

async function pedidoMesa(f: Fixture) {
  const c = await cartaDePrueba(f);
  const { id } = await f.as("dueno").mutation(pedidos.crear, { canal: "mesa", items: [{ productId: c.agua, opciones: [], cantidad: 1 }] });
  return id as Id<"orders">;
}
const pago = (f: Fixture, orderId: Id<"orders">, x: Partial<Doc<"payments">> = {}) =>
  f.t.run((ctx) =>
    ctx.db.insert("payments", {
      orderId,
      monto: 10000,
      moneda: "ARS",
      medio: "mercadopago",
      estado: "pending",
      idempotencyKey: `k${Math.random()}`,
      externalReference: `r${Math.random()}`,
      creadoEn: AHORA - 60 * MIN,
      actualizadoEn: AHORA - 60 * MIN,
      ...x,
    }),
  );
const devolucion = (f: Fixture, paymentId: Id<"payments">, x: Partial<Doc<"refunds">> = {}) =>
  f.t.run((ctx) =>
    ctx.db.insert("refunds", {
      paymentId,
      monto: 1000,
      motivo: "x",
      estado: "pending",
      idempotencyKey: `d${Math.random()}`,
      registradoPor: f.users.encargado,
      creadoEn: AHORA - 60 * MIN,
      actualizadoEn: AHORA - 60 * MIN,
      ...x,
    }),
  );
const pagoDe = (f: Fixture, id: Id<"payments">) => f.t.run((ctx) => ctx.db.get(id));
const devolucionDe = (f: Fixture, id: Id<"refunds">) => f.t.run((ctx) => ctx.db.get(id));
const eventoDe = (f: Fixture, id: Id<"webhookEvents">) => f.t.run((ctx) => ctx.db.get(id));
const intentosDe = (f: Fixture, orderId: Id<"orders">) =>
  f.t.run((ctx) => ctx.db.query("payments").withIndex("by_order", (q) => q.eq("orderId", orderId)).collect());

describe("S8: the cron", () => {
  it("runs the reconciliation every 5 minutes", () => {
    const job = (crons as unknown as { crons: Record<string, { schedule: unknown; name: string }> }).crons.conciliacion;
    expect(job.schedule).toEqual({ type: "interval", minutes: 5 });
    expect(job.name).toBe("conciliacion:conciliar");
  });
});

describe("S8 (a): webhook events to reprocess", () => {
  it("schedules signed fallido events under the cap and recibido events lost for 5+ minutes; skips everything else", async () => {
    const f = await setup();
    const cap = CONCILIACION.maxIntentos;
    const f0 = await evento(f, { estado: "fallido", intentos: 0 });
    const f1 = await evento(f, { estado: "fallido", intentos: cap - 1 });
    const viejo = await evento(f, { estado: "recibido", recibidoEn: AHORA - 6 * MIN });
    const sinFirma = await evento(f, { estado: "fallido", firmaValida: false });
    const tope = await evento(f, { estado: "fallido", intentos: cap });
    const reciente = await evento(f, { estado: "recibido", recibidoEn: AHORA - 1 * MIN });
    await evento(f, { estado: "procesado", intentos: 1 });
    await evento(f, { estado: "rechazado", firmaValida: false });
    await evento(f, { estado: "ignorado" });
    const { por, nuevas } = await conciliar(f);
    expect(por("pagosProceso:procesar")).toEqual(ids(f0, f1, viejo));
    expect(nuevas).toHaveLength(3);
    for (const id of [sinFirma, tope, reciente]) expect(por("pagosProceso:procesar")).not.toContain(id);
    // The events themselves are untouched: the record action owns their state.
    expect(await eventoDe(f, f0)).toMatchObject({ estado: "fallido", intentos: 0 });
  });

  it("schedules at most one batch per run", async () => {
    const f = await setup();
    for (let i = 0; i < CONCILIACION.lote + 5; i++) await evento(f, { estado: "fallido" });
    const { por } = await conciliar(f);
    expect(por("pagosProceso:procesar")).toHaveLength(CONCILIACION.lote);
  });

  it("a retried event is processed by the existing action (fetch stub) and stops being retried", async () => {
    const f = await setup();
    const orderId = await pedidoMesa(f);
    await pago(f, orderId, { externalReference: "ref-a", monto: 10000 });
    const id = await evento(f, { estado: "fallido", intentos: 2, recursoId: "555" });
    stubMp({ id: "555", status: "processing", status_detail: "in_process", total_amount: "100.00", currency: "ARS", external_reference: "ref-a" });
    await f.t.action(internal.pagosProceso.procesar, { recordId: id });
    expect(await eventoDe(f, id)).toMatchObject({ estado: "procesado", intentos: 3 });
    expect((await conciliar(f)).por("pagosProceso:procesar")).toEqual([]);
  });
});

describe("S8 (b): attempts past their expiry", () => {
  it("schedules `vencer` only for pending attempts whose venceEn passed (with a short grace)", async () => {
    const f = await setup();
    const orderId = await pedidoMesa(f);
    const vencido = await pago(f, orderId, { estado: "pending", venceEn: AHORA - 2 * MIN });
    await pago(f, orderId, { estado: "pending", venceEn: AHORA - 10_000 }); // vencer's own runAt is about to fire
    await pago(f, orderId, { estado: "pending", venceEn: AHORA + 5 * MIN });
    await pago(f, orderId, { estado: "expired", venceEn: AHORA - 2 * MIN });
    const { por, nuevas } = await conciliar(f);
    expect(por("pagosOnline:vencer")).toEqual([vencido]);
    expect(nuevas).toHaveLength(1);
  });

  it("an API outage leaves the attempt pending (vencer changes nothing) so the next run retries it", async () => {
    const f = await setup();
    const orderId = await pedidoMesa(f);
    const id = await pago(f, orderId, { estado: "pending", venceEn: AHORA - 2 * MIN });
    stubMp(503);
    await f.t.action(internal.pagosOnline.vencer, { recordId: id });
    expect((await pagoDe(f, id))!.estado).toBe("pending");
    expect((await conciliar(f)).por("pagosOnline:vencer")).toEqual([id]);
  });
});

/** An online take-away order with its attempt created (the preference was never created). */
async function takeawayOnline() {
  const f = await setup();
  const c = await cartaDePrueba(f);
  await f.as("dueno").mutation(fn.guardarConfiguracion, {
    horario: [{ dia: 4, desde: "20:00", hasta: "00:30" }],
    preparacionMinutos: 20,
    anticipacionMinutos: 20,
  });
  const { token } = await f.t.mutation(fn.confirmar, {
    items: [
      { productId: c.milanesa, opciones: [c.jugosa, c.queso], cantidad: 2 },
      { productId: c.flan, opciones: [], cantidad: 1 },
    ],
    nombre: "Ana Pérez",
    telefono: "11 1234-5678",
    retiro: { tipo: "lo_antes_posible" },
    pago: "online",
  });
  const order = (await f.t.run((ctx) => ctx.db.query("orders").withIndex("by_takeaway_token", (q) => q.eq("takeAway.token", token)).unique()))!;
  const [intento] = await intentosDe(f, order._id);
  return { f, token, order, intento };
}

describe("S8 (c): payments in processing", () => {
  it("schedules the re-query for processing attempts not touched for 5+ minutes", async () => {
    const f = await setup();
    const orderId = await pedidoMesa(f);
    const viejo = await pago(f, orderId, { estado: "processing", mpPaymentId: "9", actualizadoEn: AHORA - 6 * MIN });
    await pago(f, orderId, { estado: "processing", mpPaymentId: "8", actualizadoEn: AHORA - 1 * MIN });
    await pago(f, orderId, { estado: "pending", venceEn: AHORA + MIN, actualizadoEn: AHORA - 6 * MIN });
    const { por, nuevas } = await conciliar(f);
    expect(por("conciliacion:consultar")).toEqual([viejo]);
    expect(nuevas).toHaveLength(1);
  });

  it("the re-query applies the approval through the API and releases the order; a second run does not ask again", async () => {
    const { f, order, intento } = await takeawayOnline();
    await f.t.run((ctx) => ctx.db.patch(intento._id, { estado: "processing", mpPaymentId: "901", externalReference: "ref-1", actualizadoEn: AHORA - 10 * MIN }));
    stubMp({ id: "901", status: "processed", status_detail: "accredited", total_amount: (TOTAL / 100).toFixed(2), currency: "ARS", external_reference: "ref-1", transactions: { payments: [{ id: "PAY901", status: "processed" }] } });
    await f.t.action(internal.conciliacion.consultar, { recordId: intento._id });
    expect(llamadas).toEqual(["https://api.mercadopago.com/v1/orders/901"]);
    expect(await pagoDe(f, intento._id)).toMatchObject({ estado: "approved", mpPaymentId: "901", mpTransaccionId: "PAY901" });
    expect((await getOrder(f, order._id))!.takeAway!.pagoAprobadoEn).toBeTypeOf("number");
    await f.t.action(internal.conciliacion.consultar, { recordId: intento._id });
    expect(llamadas).toHaveLength(1); // no longer processing: the API is not asked again
  });

  it("L23 g: a processing attempt with only its mpOrderId is re-queried by that order id", async () => {
    const { f, intento } = await takeawayOnline();
    await f.t.run((ctx) => ctx.db.patch(intento._id, { estado: "processing", mpOrderId: "ORDTST9", externalReference: "ref-1", actualizadoEn: AHORA - 10 * MIN }));
    stubMp({ id: "ORDTST9", status: "processing", status_detail: "in_process", total_amount: (TOTAL / 100).toFixed(2), currency: "ARS", external_reference: "ref-1" });
    await f.t.action(internal.conciliacion.consultar, { recordId: intento._id });
    expect(llamadas).toEqual(["https://api.mercadopago.com/v1/orders/ORDTST9"]);
    expect(await pagoDe(f, intento._id)).toMatchObject({ estado: "processing", mpPaymentId: "ORDTST9" });
  });

  it("an API failure changes nothing but the throttle (the order keeps waiting; the attempt is not re-asked right away)", async () => {
    const { f, order, intento } = await takeawayOnline();
    await f.t.run((ctx) => ctx.db.patch(intento._id, { estado: "processing", mpPaymentId: "901", actualizadoEn: AHORA - 10 * MIN }));
    const antes = await pagoDe(f, intento._id);
    for (const falla of [503, "red"] as const) {
      stubMp(falla);
      await f.t.action(internal.conciliacion.consultar, { recordId: intento._id });
    }
    vi.stubEnv("MP_ACCESS_TOKEN", "");
    await f.t.action(internal.conciliacion.consultar, { recordId: intento._id });
    const despues = (await pagoDe(f, intento._id))!;
    expect({ ...despues, actualizadoEn: 0 }).toEqual({ ...antes!, actualizadoEn: 0 });
    // B1 (L20): a failing payment moves to the back of the batch instead of starving the others.
    expect(despues.actualizadoEn).toBeGreaterThanOrEqual(AHORA);
    expect((await conciliar(f)).por("conciliacion:consultar")).toEqual([]);
    expect((await getOrder(f, order._id))!.takeAway!.pagoAprobadoEn).toBeUndefined();
  });

  it("a payment the API still reports in process stays processing and is not re-asked right away", async () => {
    const { f, intento } = await takeawayOnline();
    await f.t.run((ctx) => ctx.db.patch(intento._id, { estado: "processing", mpPaymentId: "901", externalReference: "ref-1", actualizadoEn: AHORA - 10 * MIN }));
    stubMp({ id: "901", status: "processing", status_detail: "in_process", total_amount: (TOTAL / 100).toFixed(2), currency: "ARS", external_reference: "ref-1" });
    await f.t.action(internal.conciliacion.consultar, { recordId: intento._id });
    expect((await pagoDe(f, intento._id))!.estado).toBe("processing");
    expect((await pagoDe(f, intento._id))!.actualizadoEn).toBeGreaterThanOrEqual(AHORA);
    expect((await conciliar(f)).por("conciliacion:consultar")).toEqual([]);
  });
});

describe("S8 (d): attempts whose order was never created", () => {
  it("a young created attempt of a waiting order is retried (crearOrden) once it was idle 5+ minutes", async () => {
    const { f, intento } = await takeawayOnline();
    expect((await conciliar(f)).por("pagosOnline:crearOrden")).toEqual([]); // just created
    vi.setSystemTime(AHORA + 6 * MIN);
    expect((await conciliar(f)).por("pagosOnline:crearOrden")).toEqual([intento._id]);
    expect((await pagoDe(f, intento._id))!.estado).toBe("created");
  });

  it("an order that no longer waits is ignored: its created attempt is neither retried nor changed", async () => {
    const { f, token, order, intento } = await takeawayOnline();
    await f.t.mutation(fn.pagarEnElLocal, { token });
    vi.setSystemTime(AHORA + 2 * VENCE_MS);
    const { nuevas } = await conciliar(f);
    expect(nuevas).toEqual([]);
    expect((await pagoDe(f, intento._id))!.estado).toBe("created");
    expect((await getOrder(f, order._id))!.estado).not.toBe("cancelado");
  });

  it("older than 30 minutes: the waiting take-away order is cancelled with the motivo; the attempt stays created (S12)", async () => {
    const { f, order, intento } = await takeawayOnline();
    vi.setSystemTime(AHORA + VENCE_MS + MIN);
    const { por } = await conciliar(f);
    expect(por("pagosOnline:crearOrden")).toEqual([]); // too old to retry
    expect(await getOrder(f, order._id)).toMatchObject({ estado: "cancelado", motivoCancelacion: MENSAJES_PAGO_ONLINE.vencido });
    expect((await itemsOf(f, order._id)).every((i) => i.anulado === true)).toBe(true);
    expect((await pagoDe(f, intento._id))!.estado).toBe("created");
    // Nothing more happens on the next runs.
    vi.setSystemTime(AHORA + 2 * VENCE_MS);
    expect((await conciliar(f)).nuevas).toEqual([]);
  });

  it("another pending or processing attempt of the order keeps it waiting (its own path resolves it)", async () => {
    for (const estado of ["pending", "processing"] as const) {
      const { f, order } = await takeawayOnline();
      await pago(f, order._id, { estado, venceEn: AHORA + 30 * MIN, mpPaymentId: estado === "processing" ? "77" : undefined, creadoEn: AHORA, actualizadoEn: AHORA });
      vi.setSystemTime(AHORA + VENCE_MS + MIN);
      await conciliar(f);
      expect((await getOrder(f, order._id))!.estado).not.toBe("cancelado");
      vi.setSystemTime(AHORA);
    }
  });

  it("a stale created vianda attempt cancels the order and frees the cupo", async () => {
    const HOY = "2026-11-20";
    vi.setSystemTime(ar(`${HOY}T09:00`));
    const f = await setup();
    const platoId: Id<"viandaPlatos"> = await f.as("dueno").mutation(fn.agregarPlato, { fecha: HOY, nombre: "Milanesa", precio: 850000, cupo: 8, guarniciones: [] });
    const ana = f.asIdentity("ana", { email: "ana@cliente.com", emailVerified: true, name: "ana" });
    await ana.mutation(fn.ensureUser, {});
    await ana.mutation(fn.register, { nombre: "Ana Pérez", politicaVersion: PRIVACY_POLICY_VERSION, telefono: "+54 11 5555-1234" });
    const { token } = await ana.mutation(fn.pedirVianda, { platoId, cantidad: 2, pago: "online" });
    const order = (await f.t.run((ctx) => ctx.db.query("orders").withIndex("by_vianda_token", (q) => q.eq("vianda.token", token)).unique()))!;
    const plato = () => f.t.run((ctx) => ctx.db.get(platoId)) as Promise<Doc<"viandaPlatos">>;
    expect((await plato()).reservados).toBe(2);
    vi.setSystemTime(ar(`${HOY}T09:00`) + VENCE_MS + MIN);
    await conciliar(f);
    expect(await getOrder(f, order._id)).toMatchObject({ estado: "cancelado", motivoCancelacion: MENSAJES_PAGO_ONLINE.vencido });
    expect((await plato()).reservados).toBe(0);
    expect((await intentosDe(f, order._id))[0].estado).toBe("created");
  });
});

describe("S8 (e): pending refunds", () => {
  it("schedules pending refunds under the attempts cap idle for 5+ minutes; skips the rest", async () => {
    const f = await setup();
    const orderId = await pedidoMesa(f);
    const p = await pago(f, orderId, { estado: "approved", mpPaymentId: "5", monto: 100000 });
    const cap = CONCILIACION.maxIntentos;
    const sin = await devolucion(f, p); // `intentos` never set
    const nueve = await devolucion(f, p, { intentos: cap - 1 });
    await devolucion(f, p, { intentos: cap });
    await devolucion(f, p, { actualizadoEn: AHORA - MIN }); // just sent or failed
    await devolucion(f, p, { estado: "approved" });
    await devolucion(f, p, { estado: "rejected" });
    const { por, nuevas } = await conciliar(f);
    expect(por("devoluciones:enviar")).toEqual(ids(sin, nueve));
    expect(nuevas).toHaveLength(2);
  });

  it("a retried refund goes out with its own idempotency key and is not sent again once approved", async () => {
    const f = await setup();
    const orderId = await pedidoMesa(f);
    const p = await pago(f, orderId, { estado: "approved", mpPaymentId: "5", mpTransaccionId: "PAY5", monto: 100000 });
    const r = await devolucion(f, p, { intentos: 1, error: "503" });
    const claves: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_u: string, init: RequestInit) => {
        claves.push((init.headers as Record<string, string>)["X-Idempotency-Key"]);
        return Response.json({ id: "5", status: "processed", transactions: { refunds: [{ id: "REF7" }] } });
      }),
    );
    const clave = (await devolucionDe(f, r))!.idempotencyKey;
    await f.t.action(internal.devoluciones.enviar, { recordId: r });
    await f.t.action(internal.devoluciones.enviar, { recordId: r });
    expect(claves).toEqual([clave]);
    expect((await devolucionDe(f, r))!.estado).toBe("approved");
    expect((await conciliar(f)).por("devoluciones:enviar")).toEqual([]);
  });
});

describe("S8 (f): old rejected webhook events", () => {
  const DIA = 24 * 60 * MIN;
  it("deletes rejected events older than 30 days only", async () => {
    const f = await setup();
    const viejo = await evento(f, { estado: "rechazado", firmaValida: false, recibidoEn: AHORA - 31 * DIA });
    const nuevo = await evento(f, { estado: "rechazado", firmaValida: false, recibidoEn: AHORA - 29 * DIA });
    const procesado = await evento(f, { estado: "procesado", intentos: 1, recibidoEn: AHORA - 90 * DIA });
    const tope = await evento(f, { estado: "fallido", intentos: CONCILIACION.maxIntentos, recibidoEn: AHORA - 90 * DIA });
    const { resumen } = await conciliar(f);
    expect(await eventoDe(f, viejo)).toBeNull();
    for (const id of [nuevo, procesado, tope]) expect(await eventoDe(f, id)).not.toBeNull();
    expect(resumen.purgados).toBe(1);
  });

  it("deletes at most one batch per run", async () => {
    const f = await setup();
    for (let i = 0; i < CONCILIACION.lote + 5; i++) await evento(f, { estado: "rechazado", firmaValida: false, recibidoEn: 1 });
    await conciliar(f);
    expect(await f.t.run((ctx) => ctx.db.query("webhookEvents").collect())).toHaveLength(5);
  });
});
