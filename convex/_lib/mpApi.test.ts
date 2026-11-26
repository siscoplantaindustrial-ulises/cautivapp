import { afterEach, describe, expect, it, vi } from "vitest";
import { MpApiError, cancelarOrden, centavosADecimal, consultarOrden, crearOrden, decimalACentavos, devolverOrden } from "./mpApi";

type Call = { url: string; init: RequestInit };
let calls: Call[] = [];
function stubFetch(status: number, body: unknown) {
  calls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    }),
  );
}
const headers = (c: Call) => c.init.headers as Record<string, string>;
const json = (c: Call) => JSON.parse(String(c.init.body));

afterEach(() => vi.unstubAllGlobals());

const ORDEN = {
  id: "ORDTST01",
  status: "processed",
  status_detail: "accredited",
  total_amount: "1500.50",
  currency: "ARS",
  external_reference: "ref-1",
  transactions: {
    payments: [
      { id: "PAYTST01", amount: "1500.50", status: "processed" },
    ],
  },
};

describe("decimal amounts (L23 a)", () => {
  it("converts cents to a decimal string exactly", () => {
    expect(centavosADecimal(123450)).toBe("1234.50");
    expect(centavosADecimal(150050)).toBe("1500.50");
    expect(centavosADecimal(5)).toBe("0.05");
    expect(centavosADecimal(100)).toBe("1.00");
    expect(centavosADecimal(1999999999)).toBe("19999999.99");
  });

  it("parses a decimal string to cents without floats", () => {
    expect(decimalACentavos("1234.50")).toBe(123450);
    expect(decimalACentavos("1234.5")).toBe(123450);
    expect(decimalACentavos("1234")).toBe(123400);
    expect(decimalACentavos("0.07")).toBe(7);
    expect(decimalACentavos("19999999.99")).toBe(1999999999);
  });

  it.each(["", "1,5", "-1.00", "1.234", "1e3", " 1.00", "abc", ".5", "1."])("rejects %j", (s) => {
    expect(() => decimalACentavos(s)).toThrow(MpApiError);
  });

  it("rejects cents that are not a non-negative integer", () => {
    expect(() => centavosADecimal(1.5)).toThrow(MpApiError);
    expect(() => centavosADecimal(-1)).toThrow(MpApiError);
  });
});

describe("Mercado Pago Orders client", () => {
  it("S3: creates a Checkout Pro order with the server amount, our own external_reference and a 30 minute expiration", async () => {
    stubFetch(201, { id: "ORDTST01", checkout_url: "https://www.mercadopago.com.ar/checkout/v1/orders/ORDTST01" });
    const orden = await crearOrden({
      token: "TEST-token",
      idempotencyKey: "key-1",
      externalReference: "ref-1",
      titulo: "Take away #12",
      monto: 150050,
      backUrl: "https://bar.example/take-away/pedido/tok",
      duracionMs: 30 * 60_000,
    });
    expect(orden).toEqual({ id: "ORDTST01", checkoutUrl: "https://www.mercadopago.com.ar/checkout/v1/orders/ORDTST01" });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://api.mercadopago.com/v1/orders");
    expect(calls[0].init.method).toBe("POST");
    expect(headers(calls[0])).toMatchObject({
      Authorization: "Bearer TEST-token",
      "X-Idempotency-Key": "key-1",
      "Content-Type": "application/json",
    });
    expect(json(calls[0])).toEqual({
      type: "online",
      processing_mode: "manual",
      total_amount: "1500.50",
      external_reference: "ref-1",
      expiration_time: "PT30M",
      items: [{ title: "Take away #12", unit_price: "1500.50", quantity: 1 }],
      config: {
        online: {
          success_url: "https://bar.example/take-away/pedido/tok",
          failure_url: "https://bar.example/take-away/pedido/tok",
          pending_url: "https://bar.example/take-away/pedido/tok",
          auto_return: "approved",
        },
      },
    });
  });

  it("an order without id or checkout_url throws MpApiError", async () => {
    stubFetch(201, { id: "ORDTST01" });
    const base = { token: "t", idempotencyKey: "k", externalReference: "r", titulo: "x", monto: 100, backUrl: "https://b.example", duracionMs: 60_000 };
    await expect(crearOrden(base)).rejects.toBeInstanceOf(MpApiError);
  });

  it("R1: reads an order, converts its amount to cents and picks the processed transaction", async () => {
    stubFetch(200, {
      ...ORDEN,
      transactions: { payments: [{ id: "PAYTST00", amount: "1500.50", status: "failed" }, { id: "PAYTST01", amount: "1500.50", status: "processed" }] },
    });
    expect(await consultarOrden({ token: "TEST-token", orderId: "ORDTST01" })).toEqual({
      id: "ORDTST01",
      status: "processed",
      statusDetail: "accredited",
      monto: 150050,
      moneda: "ARS",
      externalReference: "ref-1",
      transaccionId: "PAYTST01",
    });
    expect(calls[0].url).toBe("https://api.mercadopago.com/v1/orders/ORDTST01");
    expect(calls[0].init.method).toBe("GET");
    expect(headers(calls[0])).toMatchObject({ Authorization: "Bearer TEST-token" });
  });

  it("the transaction falls back to the first payment, then to null", async () => {
    stubFetch(200, { ...ORDEN, status: "failed", transactions: { payments: [{ id: "PAYTST09", amount: "1500.50", status: "failed" }] } });
    expect((await consultarOrden({ token: "t", orderId: "ORDTST01" })).transaccionId).toBe("PAYTST09");
    stubFetch(200, { ...ORDEN, status: "created", status_detail: undefined, transactions: undefined, external_reference: undefined });
    expect(await consultarOrden({ token: "t", orderId: "ORDTST01" })).toMatchObject({
      status: "created",
      statusDetail: null,
      externalReference: null,
      transaccionId: null,
    });
  });

  it.each(["../users/me", "ORD 1", "", "a".repeat(65), "ORD/../x"])("refuses an order id like %j (never builds a path from it)", async (orderId) => {
    stubFetch(200, ORDEN);
    await expect(consultarOrden({ token: "t", orderId })).rejects.toBeInstanceOf(MpApiError);
    expect(calls).toHaveLength(0);
  });

  it("S8: a non-2xx answer throws MpApiError with the HTTP status and no token in the message", async () => {
    stubFetch(500, { message: "internal" });
    const err = await consultarOrden({ token: "SECRET-token", orderId: "ORDTST01" }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(MpApiError);
    expect((err as MpApiError).status).toBe(500);
    expect((err as MpApiError).message).not.toContain("SECRET-token");
  });

  it.each([
    ["missing currency", { ...ORDEN, currency: undefined }],
    ["missing total_amount", { ...ORDEN, total_amount: undefined }],
    ["numeric total_amount (decimals are strings)", { ...ORDEN, total_amount: 1500.5 }],
    ["malformed total_amount", { ...ORDEN, total_amount: "1.500,50" }],
    ["missing status", { ...ORDEN, status: undefined }],
    ["missing id", { ...ORDEN, id: undefined }],
  ])("S8: a malformed order throws MpApiError instead of partial data (%s)", async (_n, body) => {
    stubFetch(200, body);
    await expect(consultarOrden({ token: "t", orderId: "ORDTST01" })).rejects.toBeInstanceOf(MpApiError);
  });

  it("S7: a total refund sends an empty body with an idempotency key", async () => {
    stubFetch(201, { id: "ORDTST01", status: "refunded", transactions: { refunds: [{ id: "REFTST01" }] } });
    expect(await devolverOrden({ token: "t", orderId: "ORDTST01", idempotencyKey: "r-1" })).toEqual({ id: "REFTST01", status: "refunded" });
    expect(calls[0].url).toBe("https://api.mercadopago.com/v1/orders/ORDTST01/refund");
    expect(calls[0].init.method).toBe("POST");
    expect(headers(calls[0])).toMatchObject({ "X-Idempotency-Key": "r-1" });
    expect(calls[0].init.body).toBeUndefined();
  });

  it("S7: a partial refund names the transaction and its decimal amount", async () => {
    stubFetch(201, { id: "ORDTST01", status: "processed", status_detail: "partially_refunded" });
    expect(
      await devolverOrden({ token: "t", orderId: "ORDTST01", idempotencyKey: "r-2", transaccion: { id: "PAYTST01", monto: 25000 } }),
    ).toEqual({ id: "ORDTST01", status: "processed" });
    expect(json(calls[0])).toEqual({ transactions: [{ id: "PAYTST01", amount: "250.00" }] });
  });

  it("pago-en-mesa T10: cancelling an order is a POST to /cancel with an idempotency key and no body; a refusal throws with the status", async () => {
    stubFetch(200, { id: "ORDTST01", status: "canceled" });
    await cancelarOrden({ token: "t", orderId: "ORDTST01", idempotencyKey: "c-1" });
    expect(calls[0].url).toBe("https://api.mercadopago.com/v1/orders/ORDTST01/cancel");
    expect(calls[0].init.method).toBe("POST");
    expect(headers(calls[0])).toMatchObject({ "X-Idempotency-Key": "c-1", Authorization: "Bearer t" });
    expect(calls[0].init.body).toBeUndefined();
    stubFetch(409, {});
    const error = await cancelarOrden({ token: "t", orderId: "ORDTST01", idempotencyKey: "c-2" }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(MpApiError);
    expect((error as MpApiError).status).toBe(409);
    expect((error as MpApiError).message).not.toContain("Bearer");
    calls = [];
    await expect(cancelarOrden({ token: "t", orderId: "../x", idempotencyKey: "c-3" })).rejects.toBeInstanceOf(MpApiError);
    expect(calls).toHaveLength(0);
  });

  it("S7: a refund answer without id or status throws; a bad order id never reaches the network", async () => {
    stubFetch(201, {});
    await expect(devolverOrden({ token: "t", orderId: "ORDTST01", idempotencyKey: "r" })).rejects.toBeInstanceOf(MpApiError);
    calls = [];
    await expect(devolverOrden({ token: "t", orderId: "../x", idempotencyKey: "r" })).rejects.toBeInstanceOf(MpApiError);
    expect(calls).toHaveLength(0);
  });
});
