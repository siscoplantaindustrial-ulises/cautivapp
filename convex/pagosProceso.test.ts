// @vitest-environment edge-runtime
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import type { DatabaseWriter } from "./_generated/server";
import { ensureDefaultRoles } from "./_lib/roles";
import { modules } from "./_test/modules.helper";
import schema from "./schema";

// The order hook is a no-op until T4; spy on it (and control "the order still waits").
vi.mock("./_lib/pagosOrden", async (original) => {
  const m = await original<typeof import("./_lib/pagosOrden")>();
  return { ...m, onPagoAprobado: vi.fn(m.onPagoAprobado), pedidoEsperaPago: vi.fn(m.pedidoEsperaPago) };
});
import * as orden from "./_lib/pagosOrden";

const SECRET = "test-webhook-secret";
const MONTO = 850000;
const APROBADO = { status: "processed", detail: "accredited" } as const;
const PROCESANDO = { status: "processing", detail: "in_process" } as const;

type MpFake = { status: string; detail?: string; amount: number; currency?: string; ref?: string | null; tx?: string | null };
type Fetched = { url: string; auth: string | null };
let fetched: Fetched[];
/** API stub (Orders API): an order id answers its fake, a number answers that HTTP status, "throw" rejects. */
function stubApi(pagos: Record<string, MpFake | number | "throw">) {
  fetched = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      fetched.push({ url, auth: new Headers(init.headers).get("authorization") });
      const id = url.split("/v1/orders/")[1];
      const r = pagos[id];
      if (r === "throw") throw new TypeError("fetch failed");
      if (r === undefined || typeof r === "number") return new Response(null, { status: r ?? 404 });
      return Response.json({
        id,
        status: r.status,
        status_detail: r.detail,
        total_amount: r.amount.toFixed(2),
        currency: r.currency ?? "ARS",
        external_reference: r.ref === undefined ? "ref-1" : r.ref,
        transactions: r.tx === null ? undefined : { payments: [{ id: r.tx ?? "PAY" + id, amount: r.amount.toFixed(2), status: r.status }] },
      });
    }),
  );
}

beforeEach(() => {
  vi.stubEnv("MP_ACCESS_TOKEN", "TEST-token");
  vi.stubEnv("MP_WEBHOOK_SECRET", SECRET);
  vi.useFakeTimers();
  vi.mocked(orden.onPagoAprobado).mockClear();
  vi.mocked(orden.pedidoEsperaPago).mockClear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

type T = ReturnType<typeof convexTest>;

/** An owner with a push subscription (so notices exist), an order and a pending attempt. */
async function sembrar(estado: Doc<"payments">["estado"] = "pending", extra: Partial<Doc<"payments">> = {}) {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const db = ctx.db as unknown as DatabaseWriter;
    await ensureDefaultRoles({ db });
    const role = await db.query("roles").withIndex("by_clave", (q) => q.eq("clave", "dueno")).unique();
    const dueno = await db.insert("users", { tokenIdentifier: "https://clerk.test|dueno", email: "d@example.com", nombre: "Dueño" });
    await db.insert("memberships", { userId: dueno, roleId: role!._id, permisosExtra: [], estado: "activa" });
    await db.insert("pushSubscriptions", {
      userId: dueno,
      endpoint: "https://fcm.googleapis.com/fcm/send/1",
      p256dh: "k",
      auth: "a",
      creadoEn: 0,
    });
    // A member without the owner role never gets the notice.
    const mozo = await db.query("roles").withIndex("by_clave", (q) => q.eq("clave", "mozo")).unique();
    const otro = await db.insert("users", { tokenIdentifier: "https://clerk.test|mozo", email: "m@example.com", nombre: "Mozo" });
    await db.insert("memberships", { userId: otro, roleId: mozo!._id, permisosExtra: [], estado: "activa" });
    await db.insert("pushSubscriptions", { userId: otro, endpoint: "https://fcm.googleapis.com/fcm/send/2", p256dh: "k", auth: "a", creadoEn: 0 });
    const orderId = await db.insert("orders", { canal: "takeaway", estado: "pendiente" });
    const paymentId = await db.insert("payments", {
      orderId,
      monto: MONTO,
      moneda: "ARS",
      medio: "mercadopago",
      estado,
      idempotencyKey: "key-1",
      externalReference: "ref-1",
      creadoEn: 0,
      actualizadoEn: 0,
      ...extra,
    });
    return { dueno, orderId, paymentId };
  });
  return { t, ...ids };
}

const evento = (t: T, recursoId: string, extra: Partial<Doc<"webhookEvents">> = {}) =>
  t.run((ctx) =>
    ctx.db.insert("webhookEvents", {
      proveedor: "mercadopago",
      tipo: "order",
      recursoId,
      firmaValida: true,
      payload: "{}",
      estado: "recibido",
      intentos: 0,
      recibidoEn: 1,
      ...extra,
    }),
  );
const correr = (t: T, recordId: Id<"webhookEvents">) => t.action(internal.pagosProceso.procesar, { recordId });
const ev = (t: T, id: Id<"webhookEvents">) => t.run((ctx) => ctx.db.get(id));
const pagos = (t: T) => t.run((ctx) => ctx.db.query("payments").collect());
const pago = (t: T, id: Id<"payments">) => t.run((ctx) => ctx.db.get(id));
const auditorias = (t: T) => t.run((ctx) => ctx.db.query("auditLog").collect());
const avisos = (t: T) => t.run((ctx) => ctx.db.query("notificationDeliveries").collect());

/** Process one notification of `recursoId` end to end and return the event row. */
async function notificar(t: T, recursoId = "1001") {
  const id = await evento(t, recursoId);
  await correr(t, id);
  return (await ev(t, id))!;
}

/** R5: the owner (and only the owner) has one notice, and the audit row names the motivo. */
async function esperarRevision(t: T, dueno: Id<"users">, paymentId: Id<"payments">, motivo: RegExp) {
  const p = await pago(t, paymentId);
  expect(p!.revision).toEqual({ motivo: expect.stringMatching(motivo), en: expect.any(Number), codigo: expect.any(String) });
  const rows = await auditorias(t);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ accion: "payments.revision", entidad: "payments", entidadId: paymentId, motivo: p!.revision!.motivo });
  expect(rows[0].userId).toBeUndefined();
  const as = await avisos(t);
  expect(as).toHaveLength(1);
  expect(as[0]).toMatchObject({ userId: dueno, estado: "pendiente", intentos: 0 });
  expect(as[0].cuerpo).not.toMatch(/\d{4}/); // avisos R5: no amounts
}

const sinEfectos = async (t: T) => {
  expect(await auditorias(t)).toEqual([]);
  expect(await avisos(t)).toEqual([]);
};

describe("S4 (R1): the API is the only source of an approval", () => {
  it("pending → processing → approved through two notifications", async () => {
    const { t, paymentId, orderId } = await sembrar();
    stubApi({ "1001": { ...PROCESANDO, amount: 8500 } });
    const e1 = await notificar(t);
    expect(e1).toMatchObject({ estado: "procesado", intentos: 1 });
    expect(e1.error).toBeUndefined();
    expect(e1.procesadoEn).toEqual(expect.any(Number));
    expect(await pago(t, paymentId)).toMatchObject({ estado: "processing", mpPaymentId: "1001", monto: MONTO });
    expect(orden.onPagoAprobado).not.toHaveBeenCalled();

    stubApi({ "1001": { ...APROBADO, amount: 8500 } });
    const e2 = await notificar(t);
    expect(e2).toMatchObject({ estado: "procesado", intentos: 1 });
    const p = await pago(t, paymentId);
    expect(p).toMatchObject({ estado: "approved", mpPaymentId: "1001", orderId });
    expect(p!.revision).toBeUndefined();
    expect(await pagos(t)).toHaveLength(1);
    expect(orden.onPagoAprobado).toHaveBeenCalledTimes(1);
    expect(vi.mocked(orden.onPagoAprobado).mock.calls[0][1]).toMatchObject({ _id: paymentId, estado: "approved" });
    await sinEfectos(t);
    // the call carried the token, and only the id from the notification
    expect(fetched.map((f) => f.url)).toEqual(["https://api.mercadopago.com/v1/orders/1001"]);
    expect(fetched[0].auth).toBe("Bearer TEST-token");
  });

  it("approved on the first notification walks the valid steps (created → … → approved)", async () => {
    const { t, paymentId } = await sembrar("created");
    stubApi({ "1001": { ...APROBADO, amount: 8500 } });
    await notificar(t);
    expect(await pago(t, paymentId)).toMatchObject({ estado: "approved", mpPaymentId: "1001" });
    expect(orden.onPagoAprobado).toHaveBeenCalledTimes(1);
  });

  it("rejected: processing → rejected, no order hook, nothing to review", async () => {
    const { t, paymentId } = await sembrar("processing", { mpPaymentId: "1001" });
    stubApi({ "1001": { status: "failed", detail: "rejected_by_bank", amount: 8500 } });
    expect(await notificar(t)).toMatchObject({ estado: "procesado", intentos: 1 });
    expect(await pago(t, paymentId)).toMatchObject({ estado: "rejected", mpPaymentId: "1001" });
    expect(orden.onPagoAprobado).not.toHaveBeenCalled();
    await sinEfectos(t);
  });

  it("MP still pending keeps the payment processing; a repeated pending changes nothing", async () => {
    const { t, paymentId } = await sembrar();
    stubApi({ "1001": { ...PROCESANDO, amount: 8500 } });
    await notificar(t);
    const antes = await pago(t, paymentId);
    expect(antes).toMatchObject({ estado: "processing", mpPaymentId: "1001" });
    await notificar(t);
    expect(await pago(t, paymentId)).toEqual(antes);
    expect(await pagos(t)).toHaveLength(1);
    await sinEfectos(t);
  });
});

describe("S4 R3, S13: duplicate webhook → one movement", () => {
  it("the same payment id notified twice approves once and fires the hook once", async () => {
    const { t, paymentId } = await sembrar();
    stubApi({ "1001": { ...APROBADO, amount: 8500 } });
    await notificar(t);
    const una = await pago(t, paymentId);
    const e2 = await notificar(t);
    expect(e2).toMatchObject({ estado: "procesado", intentos: 1 });
    expect(e2.error).toBeUndefined();
    expect(await pago(t, paymentId)).toEqual(una);
    expect(await pagos(t)).toHaveLength(1);
    expect(orden.onPagoAprobado).toHaveBeenCalledTimes(1);
    await sinEfectos(t);
  });

  it("an already-refunded payment is not flagged when MP repeats 'approved'", async () => {
    const { t, paymentId } = await sembrar("partially_refunded", { mpPaymentId: "1001" });
    stubApi({ "1001": { ...APROBADO, amount: 8500 } });
    await notificar(t);
    expect(await pago(t, paymentId)).toMatchObject({ estado: "partially_refunded" });
    expect((await pago(t, paymentId))!.revision).toBeUndefined();
    expect(orden.onPagoAprobado).not.toHaveBeenCalled();
    await sinEfectos(t);
  });

  it("re-processing a revision does not audit or notify again", async () => {
    const { t, paymentId, dueno } = await sembrar();
    stubApi({ "1001": { ...APROBADO, amount: 100 } });
    await notificar(t);
    await notificar(t);
    await esperarRevision(t, dueno, paymentId, /monto/i);
  });
});

describe("S4 R5, S13: amount, currency and reference must match", () => {
  it("a different amount → revision, never approved, owner notified and audited", async () => {
    const { t, paymentId, dueno } = await sembrar();
    stubApi({ "1001": { ...APROBADO, amount: 100 } });
    expect(await notificar(t)).toMatchObject({ estado: "procesado", intentos: 1 });
    const p = await pago(t, paymentId);
    expect(p).toMatchObject({ estado: "pending", monto: MONTO });
    expect(p!.mpPaymentId).toBeUndefined();
    expect(await pagos(t)).toHaveLength(1);
    expect(orden.onPagoAprobado).not.toHaveBeenCalled();
    await esperarRevision(t, dueno, paymentId, /monto/i);
  });

  it("a second mismatched payment id on a flagged attempt is audited and notified too (no lost cobro)", async () => {
    const { t, paymentId } = await sembrar();
    stubApi({ "1001": { ...APROBADO, amount: 100 }, "1002": { ...APROBADO, amount: 200 } });
    await notificar(t, "1001");
    await notificar(t, "1002");
    await notificar(t, "1002");
    const p = await pago(t, paymentId);
    expect(p).toMatchObject({ estado: "pending" });
    expect(p!.revision!.motivo).toMatch(/1002/);
    const rows = await auditorias(t);
    expect(rows.map((r) => r.motivo)).toEqual([expect.stringMatching(/1001/), expect.stringMatching(/1002/)]);
    expect(await avisos(t)).toHaveLength(2);
  });

  it("a different currency → revision", async () => {
    const { t, paymentId, dueno } = await sembrar();
    stubApi({ "1001": { ...APROBADO, amount: 8500, currency: "USD" } });
    await notificar(t);
    expect(await pago(t, paymentId)).toMatchObject({ estado: "pending" });
    expect(orden.onPagoAprobado).not.toHaveBeenCalled();
    await esperarRevision(t, dueno, paymentId, /moneda/i);
  });

  it.each([0])("a non-positive API amount (%s) → revision", async (amount) => {
    const { t, paymentId, dueno } = await sembrar();
    stubApi({ "1001": { ...APROBADO, amount } });
    await notificar(t);
    expect(await pago(t, paymentId)).toMatchObject({ estado: "pending" });
    expect(orden.onPagoAprobado).not.toHaveBeenCalled();
    await esperarRevision(t, dueno, paymentId, /monto/i);
  });

  it.each([["other-ref"], [null]])("an unknown reference (%s) creates no payment: event processed with error, owner notified", async (ref) => {
    const { t, paymentId, dueno } = await sembrar();
    stubApi({ "1001": { ...APROBADO, amount: 8500, ref } });
    const e = await notificar(t);
    expect(e).toMatchObject({ estado: "procesado", intentos: 1 });
    expect(e.error).toMatch(/referencia/i);
    expect(await pagos(t)).toHaveLength(1);
    expect(await pago(t, paymentId)).toMatchObject({ estado: "pending" });
    expect((await pago(t, paymentId))!.revision).toBeUndefined();
    expect(orden.onPagoAprobado).not.toHaveBeenCalled();
    expect(await auditorias(t)).toEqual([]);
    const as = await avisos(t);
    expect(as).toHaveLength(1);
    expect(as[0]).toMatchObject({ userId: dueno, estado: "pendiente" });
  });
});

describe("S4 L4 D4: a status with no valid path never moves the state", () => {
  it.each(["refunded", "charged_back", "something_new"])("%s on an approved payment → revision, still approved", async (status) => {
    const { t, paymentId, dueno } = await sembrar("approved", { mpPaymentId: "1001" });
    stubApi({ "1001": { status, amount: 8500 } });
    await notificar(t);
    expect(await pago(t, paymentId)).toMatchObject({ estado: "approved" });
    expect(await pagos(t)).toHaveLength(1);
    await esperarRevision(t, dueno, paymentId, /estado/i);
  });

  it("an approved payment never goes back to processing", async () => {
    const { t, paymentId, dueno } = await sembrar("approved", { mpPaymentId: "1001" });
    stubApi({ "1001": { ...PROCESANDO, amount: 8500 } });
    await notificar(t);
    expect(await pago(t, paymentId)).toMatchObject({ estado: "approved" });
    await esperarRevision(t, dueno, paymentId, /estado/i);
  });
});

describe("L23 b: Orders statuses the state machine handles without a human", () => {
  it("canceled on a pending attempt → cancelled, no revision, no hook", async () => {
    const { t, paymentId } = await sembrar("pending");
    stubApi({ "1001": { status: "canceled", detail: "canceled", amount: 8500 } });
    expect(await notificar(t)).toMatchObject({ estado: "procesado", intentos: 1 });
    expect(await pago(t, paymentId)).toMatchObject({ estado: "cancelled", mpPaymentId: "1001" });
    expect((await pago(t, paymentId))!.revision).toBeUndefined();
    expect(orden.onPagoAprobado).not.toHaveBeenCalled();
    await sinEfectos(t);
  });

  it("canceled/expired (the checkout lapsed by itself) on a pending attempt → expired, no revision", async () => {
    const { t, paymentId } = await sembrar("pending");
    stubApi({ "1001": { status: "canceled", detail: "expired", amount: 8500 } });
    await notificar(t);
    expect(await pago(t, paymentId)).toMatchObject({ estado: "expired", mpPaymentId: "1001" });
    expect((await pago(t, paymentId))!.revision).toBeUndefined();
    await sinEfectos(t);
  });

  it("canceled on a processing attempt → rejected (no money moved), no revision", async () => {
    const { t, paymentId } = await sembrar("processing", { mpPaymentId: "1001" });
    stubApi({ "1001": { status: "canceled", detail: "expired", amount: 8500 } });
    await notificar(t);
    expect(await pago(t, paymentId)).toMatchObject({ estado: "rejected" });
    expect((await pago(t, paymentId))!.revision).toBeUndefined();
    await sinEfectos(t);
  });

  it("created (order waiting for the payer) on a created attempt → pending", async () => {
    const { t, paymentId } = await sembrar("created");
    stubApi({ "1001": { status: "created", amount: 8500 } });
    await notificar(t);
    expect(await pago(t, paymentId)).toMatchObject({ estado: "pending", mpPaymentId: "1001" });
    await sinEfectos(t);
  });

  it("failed on a processing attempt → rejected, nothing to review", async () => {
    const { t, paymentId } = await sembrar("processing", { mpPaymentId: "1001" });
    stubApi({ "1001": { status: "failed", detail: "rejected_by_bank", amount: 8500 } });
    await notificar(t);
    expect(await pago(t, paymentId)).toMatchObject({ estado: "rejected" });
    await sinEfectos(t);
  });

  it("refunded on a payment that is already refunded, or that has an app refund → nothing changes, no revision", async () => {
    const { t, paymentId } = await sembrar("refunded", { mpPaymentId: "1001" });
    stubApi({ "1001": { status: "refunded", detail: "refunded", amount: 8500 } });
    expect(await notificar(t)).toMatchObject({ estado: "procesado" });
    expect(await pago(t, paymentId)).toMatchObject({ estado: "refunded" });
    await sinEfectos(t);

    const otro = await sembrar("approved", { mpPaymentId: "1001" });
    await otro.t.run((ctx) =>
      ctx.db.insert("refunds", { paymentId: otro.paymentId, monto: MONTO, motivo: "x", estado: "pending", idempotencyKey: "r", registradoPor: otro.dueno, creadoEn: 0, actualizadoEn: 0 }),
    );
    stubApi({ "1001": { status: "refunded", detail: "refunded", amount: 8500 } });
    await notificar(otro.t);
    expect(await pago(otro.t, otro.paymentId)).toMatchObject({ estado: "approved" });
    expect((await pago(otro.t, otro.paymentId))!.revision).toBeUndefined();
    await sinEfectos(otro.t);
  });

  it("refunded on an approved payment with no refund of ours (made outside the app) → revision", async () => {
    const { t, paymentId, dueno } = await sembrar("approved", { mpPaymentId: "1001" });
    stubApi({ "1001": { status: "refunded", detail: "refunded", amount: 8500 } });
    await notificar(t);
    expect(await pago(t, paymentId)).toMatchObject({ estado: "approved" });
    await esperarRevision(t, dueno, paymentId, /estado/i);
  });
});

describe("L23 c: order ids and transactions", () => {
  it("an attempt is found by its mpOrderId even when the API carries no reference; the approval stores the PAY transaction", async () => {
    const { t, paymentId } = await sembrar("pending", { mpOrderId: "1001" });
    stubApi({ "1001": { ...APROBADO, amount: 8500, ref: null, tx: "PAYTX1" } });
    expect(await notificar(t)).toMatchObject({ estado: "procesado", intentos: 1 });
    expect(await pago(t, paymentId)).toMatchObject({ estado: "approved", mpOrderId: "1001", mpPaymentId: "1001", mpTransaccionId: "PAYTX1" });
    expect(await pagos(t)).toHaveLength(1);
    expect(orden.onPagoAprobado).toHaveBeenCalledTimes(1);
    await sinEfectos(t);
  });

  it("a late approval row (D2) records the order id and its transaction", async () => {
    const { t, paymentId } = await sembrar("expired");
    stubApi({ "1001": { ...APROBADO, amount: 8500, tx: "PAYTX2" } });
    await notificar(t);
    const nueva = (await pagos(t)).find((p) => p._id !== paymentId)!;
    expect(nueva).toMatchObject({ mpPaymentId: "1001", mpOrderId: "1001", mpTransaccionId: "PAYTX2", idempotencyKey: "mp:1001" });
  });

  it("an order with no transaction approves without mpTransaccionId", async () => {
    const { t, paymentId } = await sembrar("pending");
    stubApi({ "1001": { ...APROBADO, amount: 8500, tx: null } });
    await notificar(t);
    const p = await pago(t, paymentId);
    expect(p).toMatchObject({ estado: "approved" });
    expect(p!.mpTransaccionId).toBeUndefined();
  });

  it("a negative or malformed amount is not parseable: event fallido, payment untouched", async () => {
    const { t, paymentId } = await sembrar();
    const antes = await pago(t, paymentId);
    stubApi({ "1001": { ...APROBADO, amount: -85 } });
    const e = await notificar(t);
    expect(e).toMatchObject({ estado: "fallido", intentos: 1 });
    expect(await pago(t, paymentId)).toEqual(antes);
    expect(orden.onPagoAprobado).not.toHaveBeenCalled();
    await sinEfectos(t);
  });

  it("a legacy event of type payment is never processed (no API call, no change)", async () => {
    const { t, paymentId } = await sembrar();
    stubApi({ "1001": { ...APROBADO, amount: 8500 } });
    const id = await evento(t, "1001", { tipo: "payment" });
    await correr(t, id);
    expect(fetched).toEqual([]);
    expect(await ev(t, id)).toMatchObject({ estado: "ignorado", intentos: 0 });
    expect(await pago(t, paymentId)).toMatchObject({ estado: "pending" });
  });

  it("an orders_v2 event is processed like an order event", async () => {
    const { t, paymentId } = await sembrar();
    stubApi({ "1001": { ...APROBADO, amount: 8500 } });
    const id = await evento(t, "1001", { tipo: "orders_v2" });
    await correr(t, id);
    expect(await ev(t, id)).toMatchObject({ estado: "procesado", intentos: 1 });
    expect(await pago(t, paymentId)).toMatchObject({ estado: "approved" });
  });
});

describe("S4 L4 D2: a late approval on a closed attempt is a new approved row", () => {
  it.each(["rejected", "expired", "cancelled"] as const)("approved on a %s attempt → new approved row with revision", async (estado) => {
    const { t, paymentId, orderId, dueno } = await sembrar(estado, estado === "rejected" ? { mpPaymentId: "999" } : {});
    stubApi({ "1001": { ...APROBADO, amount: 8500 } });
    expect(await notificar(t)).toMatchObject({ estado: "procesado", intentos: 1 });
    const filas = await pagos(t);
    expect(filas).toHaveLength(2);
    expect(await pago(t, paymentId)).toMatchObject({ estado }); // the closed attempt is untouched
    const nueva = filas.find((p) => p._id !== paymentId)!;
    expect(nueva).toMatchObject({ orderId, monto: MONTO, moneda: "ARS", medio: "mercadopago", estado: "approved", mpPaymentId: "1001" });
    expect(nueva.revision).toEqual({ motivo: "aprobado sobre un intento cerrado (pago de Mercado Pago 1001)", en: expect.any(Number), codigo: "intento_cerrado" });
    expect(orden.onPagoAprobado).toHaveBeenCalledTimes(1);
    expect(vi.mocked(orden.onPagoAprobado).mock.calls[0][1]).toMatchObject({ _id: nueva._id });
    await esperarRevision(t, dueno, nueva._id, /intento cerrado/);

    // the same notification again adds nothing
    await notificar(t);
    expect(await pagos(t)).toHaveLength(2);
    expect(orden.onPagoAprobado).toHaveBeenCalledTimes(1);
  });

  it.each(["expired", "cancelled"] as const)("approved on a %s attempt already bound to the same order id → new approved row", async (estado) => {
    const { t, paymentId } = await sembrar(estado, { mpPaymentId: "1001", mpOrderId: "1001" });
    stubApi({ "1001": { ...APROBADO, amount: 8500 } });
    await notificar(t);
    const filas = await pagos(t);
    expect(filas.filter((f) => f.estado === "approved")).toHaveLength(1);
    expect(await pago(t, paymentId)).toMatchObject({ estado });
    const nueva = filas.find((f) => f.estado === "approved")!;
    expect(nueva.revision?.motivo).toBe("aprobado sobre un intento cerrado (pago de Mercado Pago 1001)");
    expect(orden.onPagoAprobado).toHaveBeenCalledTimes(1);
    await notificar(t); // replay adds nothing
    expect(await pagos(t)).toHaveLength(2);
    expect(orden.onPagoAprobado).toHaveBeenCalledTimes(1);
  });

  it.each(["expired", "cancelled"] as const)("pending read applied, then the attempt becomes %s, then approved → one approved row", async (estado) => {
    const { t, paymentId } = await sembrar();
    stubApi({ "1001": { status: "created", amount: 8500 } });
    await notificar(t);
    await t.run((ctx) => ctx.db.patch(paymentId, { estado }));
    stubApi({ "1001": { ...APROBADO, amount: 8500 } });
    await notificar(t);
    await notificar(t);
    const filas = await pagos(t);
    expect(filas).toHaveLength(2);
    expect(filas.filter((f) => f.estado === "approved")).toHaveLength(1);
    expect(filas.find((f) => f.estado === "approved")!.revision?.motivo).toMatch(/intento cerrado/);
    expect(await pago(t, paymentId)).toMatchObject({ estado });
  });

  it("approved on a still-open attempt bound to the same order id approves it in place", async () => {
    const { t, paymentId } = await sembrar("pending", { mpPaymentId: "1001", mpOrderId: "1001" });
    stubApi({ "1001": { ...APROBADO, amount: 8500 } });
    await notificar(t);
    await notificar(t);
    expect(await pagos(t)).toHaveLength(1);
    expect(await pago(t, paymentId)).toMatchObject({ estado: "approved" });
    expect(orden.onPagoAprobado).toHaveBeenCalledTimes(1);
  });

  it("no revision when the order still waits for its payment and the amount matches", async () => {
    const { t, paymentId } = await sembrar("expired");
    vi.mocked(orden.pedidoEsperaPago).mockResolvedValue(true);
    stubApi({ "1001": { ...APROBADO, amount: 8500 } });
    await notificar(t);
    const nueva = (await pagos(t)).find((p) => p._id !== paymentId)!;
    expect(nueva).toMatchObject({ estado: "approved", mpPaymentId: "1001" });
    expect(nueva.revision).toBeUndefined();
    expect(orden.onPagoAprobado).toHaveBeenCalledTimes(1);
    await sinEfectos(t);
    vi.mocked(orden.pedidoEsperaPago).mockReset();
  });

  it("a second approved payment on an approved attempt → new row flagged as duplicate", async () => {
    const { t, paymentId, dueno } = await sembrar("approved", { mpPaymentId: "1001" });
    stubApi({ "1002": { ...APROBADO, amount: 8500 } });
    await notificar(t, "1002");
    const filas = await pagos(t);
    expect(filas).toHaveLength(2);
    expect(await pago(t, paymentId)).toMatchObject({ estado: "approved", mpPaymentId: "1001" });
    const nueva = filas.find((p) => p._id !== paymentId)!;
    expect(nueva).toMatchObject({ estado: "approved", mpPaymentId: "1002", monto: MONTO });
    expect(nueva.revision?.motivo).toBe("pago duplicado (pago de Mercado Pago 1002)");
    await esperarRevision(t, dueno, nueva._id, /duplicado/);
  });

  it("another MP payment that is not approved never changes the attempt", async () => {
    const { t, paymentId } = await sembrar("processing", { mpPaymentId: "1001" });
    stubApi({ "1002": { status: "failed", detail: "rejected_by_bank", amount: 8500 } });
    expect(await notificar(t, "1002")).toMatchObject({ estado: "procesado" });
    expect(await pago(t, paymentId)).toMatchObject({ estado: "processing", mpPaymentId: "1001" });
    expect(await pagos(t)).toHaveLength(1);
    await sinEfectos(t);
  });

  it("a late approval with a different amount is flagged on the attempt, no row added", async () => {
    const { t, paymentId, dueno } = await sembrar("expired");
    stubApi({ "1001": { ...APROBADO, amount: 1 } });
    await notificar(t);
    expect(await pagos(t)).toHaveLength(1);
    expect(await pago(t, paymentId)).toMatchObject({ estado: "expired" });
    expect(orden.onPagoAprobado).not.toHaveBeenCalled();
    await esperarRevision(t, dueno, paymentId, /monto/i);
  });
});

describe("S4 L8: API failures leave the payment untouched and the event retryable (S8)", () => {
  const intacto = async (t: T, paymentId: Id<"payments">, antes: Doc<"payments"> | null) => {
    expect(await pago(t, paymentId)).toEqual(antes);
    expect(await pagos(t)).toHaveLength(1);
    expect(orden.onPagoAprobado).not.toHaveBeenCalled();
    await sinEfectos(t);
  };

  it("API 500 → event fallido with the error, intentos + 1", async () => {
    const { t, paymentId } = await sembrar();
    const antes = await pago(t, paymentId);
    stubApi({ "1001": 500 });
    const e = await notificar(t);
    expect(e).toMatchObject({ estado: "fallido", intentos: 1 });
    expect(e.error).toContain("500");
    expect(e.error).not.toContain("TEST-token");
    expect(e.procesadoEn).toBeUndefined();
    await intacto(t, paymentId, antes);
  });

  it("network error → event fallido", async () => {
    const { t, paymentId } = await sembrar();
    const antes = await pago(t, paymentId);
    stubApi({ "1001": "throw" });
    const e = await notificar(t);
    expect(e).toMatchObject({ estado: "fallido", intentos: 1 });
    expect(e.error).toEqual(expect.any(String));
    await intacto(t, paymentId, antes);
  });

  it("missing MP_ACCESS_TOKEN → event fallido, the API is never called", async () => {
    vi.stubEnv("MP_ACCESS_TOKEN", "");
    const { t, paymentId } = await sembrar();
    const antes = await pago(t, paymentId);
    stubApi({ "1001": { ...APROBADO, amount: 8500 } });
    const e = await notificar(t);
    expect(e).toMatchObject({ estado: "fallido", intentos: 1 });
    expect(e.error).toMatch(/MP_ACCESS_TOKEN/);
    expect(fetched).toEqual([]);
    await intacto(t, paymentId, antes);
  });

  it("a failed event is processed again later: intentos counts every attempt", async () => {
    const { t, paymentId } = await sembrar();
    const id = await evento(t, "1001");
    stubApi({ "1001": 500 });
    await correr(t, id);
    stubApi({ "1001": 500 });
    await correr(t, id);
    expect(await ev(t, id)).toMatchObject({ estado: "fallido", intentos: 2 });
    stubApi({ "1001": { ...APROBADO, amount: 8500 } });
    await correr(t, id);
    const e = (await ev(t, id))!;
    expect(e).toMatchObject({ estado: "procesado", intentos: 3 });
    expect(e.error).toBeUndefined();
    expect(await pago(t, paymentId)).toMatchObject({ estado: "approved" });
  });

  it("an event already processed is not processed again", async () => {
    const { t } = await sembrar();
    const id = await evento(t, "1001", { estado: "procesado", intentos: 1, procesadoEn: 5 });
    stubApi({ "1001": { ...APROBADO, amount: 8500 } });
    await correr(t, id);
    expect(fetched).toEqual([]);
    expect(await ev(t, id)).toMatchObject({ estado: "procesado", intentos: 1, procesadoEn: 5 });
  });
});

/** Same signing as pagosWebhook.test.ts (manifest `id:…;request-id:…;ts:…;`). */
async function hmacHex(manifest: string, secret = SECRET): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(manifest));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function enviar(t: T, o: { dataId: string; type: string; secret?: string }) {
  const firma = `ts=10,v1=${await hmacHex(`id:${o.dataId};request-id:r-1;ts:10;`, o.secret)}`;
  return t.fetch(`/mercadopago/webhook?data.id=${o.dataId}&type=${o.type}`, {
    method: "POST",
    headers: { "x-request-id": "r-1", "x-signature": firma },
    body: "{}",
  });
}
const terminar = (t: T) => t.finishAllScheduledFunctions(() => vi.runAllTimers());

describe("S4: the recorded webhook schedules the processor", () => {
  it("a signed payment notification is processed after being recorded (S13: webhook before the return)", async () => {
    const { t, paymentId } = await sembrar();
    stubApi({ "1001": { ...APROBADO, amount: 8500 } });
    expect((await enviar(t, { dataId: "1001", type: "order" })).status).toBe(200);
    await terminar(t);
    const [e, ...resto] = await t.run((ctx) => ctx.db.query("webhookEvents").collect());
    expect(resto).toEqual([]);
    expect(e).toMatchObject({ estado: "procesado", intentos: 1, firmaValida: true });
    expect(await pago(t, paymentId)).toMatchObject({ estado: "approved", mpPaymentId: "1001" });
  });

  it("R4: an invalid signature is recorded as rechazado and never processed", async () => {
    const { t, paymentId } = await sembrar();
    stubApi({ "1001": { ...APROBADO, amount: 8500 } });
    expect((await enviar(t, { dataId: "1001", type: "order", secret: "wrong" })).status).toBe(401);
    await terminar(t);
    const [e] = await t.run((ctx) => ctx.db.query("webhookEvents").collect());
    expect(e).toMatchObject({ estado: "rechazado", intentos: 0, firmaValida: false });
    expect(fetched).toEqual([]);
    expect(await pago(t, paymentId)).toMatchObject({ estado: "pending" });
  });

  it("R4: even when asked directly, an event with an invalid signature is not processed", async () => {
    const { t, paymentId } = await sembrar();
    stubApi({ "1001": { ...APROBADO, amount: 8500 } });
    for (const estado of ["rechazado", "recibido"] as const) {
      const id = await evento(t, "1001", { firmaValida: false, estado });
      await correr(t, id);
      expect(await ev(t, id)).toMatchObject({ estado, intentos: 0 });
    }
    expect(fetched).toEqual([]);
    expect(await pago(t, paymentId)).toMatchObject({ estado: "pending" });
    expect(orden.onPagoAprobado).not.toHaveBeenCalled();
  });

  it.each(["recibido", "fallido"] as const)("A1: a signed legacy payment event left %s becomes ignorado, never re-scheduled", async (estado) => {
    const { t } = await sembrar();
    stubApi({});
    const id = await evento(t, "77", { tipo: "payment", estado });
    await correr(t, id);
    expect(await ev(t, id)).toMatchObject({ estado: "ignorado", intentos: 0 });
    expect(fetched).toEqual([]);
  });

  it("another topic is recorded as ignored and not processed", async () => {
    const { t } = await sembrar();
    stubApi({});
    expect((await enviar(t, { dataId: "77", type: "merchant_order" })).status).toBe(200);
    await terminar(t);
    const [e] = await t.run((ctx) => ctx.db.query("webhookEvents").collect());
    expect(e).toMatchObject({ estado: "ignorado", intentos: 0 });
    expect(fetched).toEqual([]);
  });

  it("an API failure after a signed delivery leaves the event fallido for the reconciliation", async () => {
    const { t, paymentId } = await sembrar();
    stubApi({ "1001": 500 });
    await enviar(t, { dataId: "1001", type: "order" });
    await terminar(t);
    const [e] = await t.run((ctx) => ctx.db.query("webhookEvents").collect());
    expect(e).toMatchObject({ estado: "fallido", intentos: 1 });
    expect(await pago(t, paymentId)).toMatchObject({ estado: "pending" });
  });
});

describe("T2 S3: every review stores the code of its cause", () => {
  const codigoDe = async (t: T, id: Id<"payments">) => (await pago(t, id))!.revision?.codigo;
  const conPedido = (t: T, orderId: Id<"orders">, pago: "online" | "al_retirar", estado?: Doc<"orders">["estado"]) =>
    t.run((ctx) =>
      ctx.db.patch(orderId, {
        ...(estado !== undefined ? { estado } : {}),
        takeAway: { token: "tok", nombre: "Ana", telefono: "+541112345678", retiroEn: 1, loAntesPosible: true, pago },
      }),
    );

  it.each([
    ["monto_invalido", "pending", { ...APROBADO, amount: 0 }],
    ["moneda", "pending", { ...APROBADO, amount: 8500, currency: "USD" }],
    ["monto_distinto", "pending", { ...APROBADO, amount: 1 }],
    ["devolucion_externa", "approved", { status: "refunded", amount: 8500 }],
    ["estado_desconocido", "approved", { status: "something_new", amount: 8500 }],
    ["estado_invalido", "approved", { ...PROCESANDO, amount: 8500 }],
  ] as const)("%s", async (codigo, estado, mp) => {
    const { t, paymentId } = await sembrar(estado, estado === "approved" ? { mpPaymentId: "1001" } : {});
    stubApi({ "1001": mp });
    await notificar(t);
    expect(await codigoDe(t, paymentId)).toBe(codigo);
  });

  it("pago_duplicado: a second approved payment on an approved attempt", async () => {
    const { t, paymentId } = await sembrar("approved", { mpPaymentId: "1001" });
    stubApi({ "1002": { ...APROBADO, amount: 8500 } });
    await notificar(t, "1002");
    const nueva = (await pagos(t)).find((p) => p._id !== paymentId)!;
    expect(nueva.revision?.codigo).toBe("pago_duplicado");
  });

  it("intento_cerrado: an approval on a closed attempt", async () => {
    const { t, paymentId } = await sembrar("expired");
    stubApi({ "1001": { ...APROBADO, amount: 8500 } });
    await notificar(t);
    const nueva = (await pagos(t)).find((p) => p._id !== paymentId)!;
    expect(nueva.revision?.codigo).toBe("intento_cerrado");
  });

  it("intento_con_otro_pago: an approval on an open attempt tied to another payment", async () => {
    const { t, paymentId } = await sembrar("pending", { mpPaymentId: "999" });
    stubApi({ "1001": { ...APROBADO, amount: 8500 } });
    await notificar(t);
    const nueva = (await pagos(t)).find((p) => p._id !== paymentId)!;
    expect(nueva.revision?.codigo).toBe("intento_con_otro_pago");
  });

  it("pedido_cancelado: an approval for a cancelled order", async () => {
    const { t, paymentId, orderId } = await sembrar("pending");
    await conPedido(t, orderId, "online", "cancelado");
    stubApi({ "1001": { ...APROBADO, amount: 8500 } });
    await notificar(t);
    expect(await codigoDe(t, paymentId)).toBe("pedido_cancelado");
  });

  it("pedido_al_retirar: an approval for a pay-at-pickup order", async () => {
    const { t, paymentId, orderId } = await sembrar("pending");
    await conPedido(t, orderId, "al_retirar");
    stubApi({ "1001": { ...APROBADO, amount: 8500 } });
    await notificar(t);
    expect(await codigoDe(t, paymentId)).toBe("pedido_al_retirar");
  });

  it("pago_duplicado: an approval for an order already paid", async () => {
    const { t, paymentId, orderId } = await sembrar("pending");
    await conPedido(t, orderId, "online");
    await t.run(async (ctx) => {
      const o = (await ctx.db.get(orderId))!;
      await ctx.db.patch(orderId, { takeAway: { ...o.takeAway!, pagoAprobadoEn: 5 } });
    });
    stubApi({ "1001": { ...APROBADO, amount: 8500 } });
    await notificar(t);
    expect(await codigoDe(t, paymentId)).toBe("pago_duplicado");
  });
});

describe("T2 S4: canceled on an expired attempt is ignored", () => {
  it("no revision, no aviso, no audit, no state change, idempotent", async () => {
    const { t, paymentId, orderId } = await sembrar("expired");
    const antes = await pago(t, paymentId);
    const pedidoAntes = await t.run((ctx) => ctx.db.get(orderId));
    stubApi({ "1001": { status: "canceled", detail: "canceled", amount: 8500 } });
    expect(await notificar(t)).toMatchObject({ estado: "procesado", intentos: 1 });
    expect(await notificar(t)).toMatchObject({ estado: "procesado", intentos: 1 });
    expect(await pago(t, paymentId)).toEqual(antes);
    expect(await t.run((ctx) => ctx.db.get(orderId))).toEqual(pedidoAntes);
    expect(await pagos(t)).toHaveLength(1);
    await sinEfectos(t);
  });

  it("another status that does not fit an expired attempt still flags", async () => {
    const { t, paymentId, dueno } = await sembrar("expired");
    stubApi({ "1001": { ...PROCESANDO, amount: 8500 } });
    await notificar(t);
    expect(await pago(t, paymentId)).toMatchObject({ estado: "expired" });
    expect((await pago(t, paymentId))!.revision?.codigo).toBe("estado_invalido");
    await esperarRevision(t, dueno, paymentId, /no es válido para un pago expired/);
  });

  it("a canceled order with another amount on an expired attempt still flags", async () => {
    const { t, paymentId, dueno } = await sembrar("expired");
    stubApi({ "1001": { status: "canceled", detail: "canceled", amount: 1 } });
    await notificar(t);
    await esperarRevision(t, dueno, paymentId, /monto/i);
  });
});
