import { afterEach, describe, expect, it, vi } from "vitest";
import { MpApiError, buscarPagos, consultarPago, crearPreferencia, devolver } from "./mpApi";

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

describe("Mercado Pago API client", () => {
  it("S3: creates a Checkout Pro preference with the server amount and our own external_reference", async () => {
    stubFetch(201, { id: "pref-1", init_point: "https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=pref-1" });
    const pref = await crearPreferencia({
      token: "TEST-token",
      idempotencyKey: "key-1",
      externalReference: "ref-1",
      titulo: "Take away #12",
      monto: 150050,
      backUrl: "https://bar.example/take-away/pedido/tok",
      expiraEn: Date.UTC(2026, 10, 20, 15, 0, 0),
    });
    expect(pref).toEqual({ id: "pref-1", checkoutUrl: "https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=pref-1" });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://api.mercadopago.com/checkout/preferences");
    expect(calls[0].init.method).toBe("POST");
    expect(headers(calls[0])).toMatchObject({
      Authorization: "Bearer TEST-token",
      "X-Idempotency-Key": "key-1",
      "Content-Type": "application/json",
    });
    expect(json(calls[0])).toEqual({
      items: [{ id: "ref-1", title: "Take away #12", quantity: 1, currency_id: "ARS", unit_price: 1500.5 }],
      external_reference: "ref-1",
      back_urls: {
        success: "https://bar.example/take-away/pedido/tok",
        failure: "https://bar.example/take-away/pedido/tok",
        pending: "https://bar.example/take-away/pedido/tok",
      },
      auto_return: "approved",
      expires: true,
      expiration_date_to: "2026-11-20T15:00:00.000Z",
    });
  });

  it("R1: reads a payment and converts its amount to cents", async () => {
    stubFetch(200, {
      id: 987654321,
      status: "approved",
      status_detail: "accredited",
      transaction_amount: 1500.5,
      currency_id: "ARS",
      external_reference: "ref-1",
    });
    expect(await consultarPago({ token: "TEST-token", paymentId: "987654321" })).toEqual({
      id: "987654321",
      status: "approved",
      monto: 150050,
      moneda: "ARS",
      externalReference: "ref-1",
    });
    expect(calls[0].url).toBe("https://api.mercadopago.com/v1/payments/987654321");
    expect(calls[0].init.method).toBe("GET");
    expect(headers(calls[0])).toMatchObject({ Authorization: "Bearer TEST-token" });
  });

  it("refuses a payment id that is not numeric (never builds a path from it)", async () => {
    stubFetch(200, {});
    await expect(consultarPago({ token: "t", paymentId: "../users/me" })).rejects.toBeInstanceOf(MpApiError);
    expect(calls).toHaveLength(0);
  });

  it("S7: refunds a partial amount in pesos with an idempotency key", async () => {
    stubFetch(201, { id: 555, status: "approved", amount: 250 });
    expect(await devolver({ token: "t", paymentId: "987654321", monto: 25000, idempotencyKey: "r-1" })).toEqual({
      id: "555",
      status: "approved",
    });
    expect(calls[0].url).toBe("https://api.mercadopago.com/v1/payments/987654321/refunds");
    expect(calls[0].init.method).toBe("POST");
    expect(headers(calls[0])).toMatchObject({ "X-Idempotency-Key": "r-1" });
    expect(json(calls[0])).toEqual({ amount: 250 });
  });

  it("S8: a non-2xx answer throws MpApiError with the HTTP status and no token in the message", async () => {
    stubFetch(500, { message: "internal" });
    const err = await consultarPago({ token: "SECRET-token", paymentId: "1" }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(MpApiError);
    expect((err as MpApiError).status).toBe(500);
    expect((err as MpApiError).message).not.toContain("SECRET-token");
  });

  it("S8: a malformed answer throws MpApiError instead of returning partial data", async () => {
    stubFetch(200, { id: 1, status: "approved" });
    await expect(consultarPago({ token: "t", paymentId: "1" })).rejects.toBeInstanceOf(MpApiError);
  });

  it("S9: searches the payments of an external_reference and maps each result like consultarPago", async () => {
    stubFetch(200, {
      paging: { total: 2 },
      results: [
        { id: 11, status: "rejected", transaction_amount: 1500.5, currency_id: "ARS", external_reference: "ref 1/x" },
        { id: 12, status: "approved", transaction_amount: 1500.5, currency_id: "ARS", external_reference: "ref 1/x" },
      ],
    });
    expect(await buscarPagos({ token: "TEST-token", externalReference: "ref 1/x" })).toEqual([
      { id: "11", status: "rejected", monto: 150050, moneda: "ARS", externalReference: "ref 1/x" },
      { id: "12", status: "approved", monto: 150050, moneda: "ARS", externalReference: "ref 1/x" },
    ]);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://api.mercadopago.com/v1/payments/search?external_reference=ref%201%2Fx");
    expect(calls[0].init.method).toBe("GET");
    expect(headers(calls[0])).toMatchObject({ Authorization: "Bearer TEST-token" });
  });

  it("S9: no payments found is an empty list, not an error", async () => {
    stubFetch(200, { results: [] });
    expect(await buscarPagos({ token: "t", externalReference: "ref-1" })).toEqual([]);
  });

  it("S8: a failing or malformed search throws MpApiError (the caller changes nothing)", async () => {
    stubFetch(503, {});
    const err = await buscarPagos({ token: "SECRET-token", externalReference: "ref-1" }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(MpApiError);
    expect((err as MpApiError).status).toBe(503);
    expect((err as MpApiError).message).not.toContain("SECRET-token");
    stubFetch(200, {});
    await expect(buscarPagos({ token: "t", externalReference: "ref-1" })).rejects.toBeInstanceOf(MpApiError);
    stubFetch(200, { results: [{ id: 1, status: "approved" }] });
    await expect(buscarPagos({ token: "t", externalReference: "ref-1" })).rejects.toBeInstanceOf(MpApiError);
  });
});
