// @vitest-environment edge-runtime
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import schema from "./schema";
import { modules } from "./_test/modules.helper";

const SECRET = "test-webhook-secret";

async function hmacHex(manifest: string, secret = SECRET): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(manifest));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function post(t: ReturnType<typeof convexTest>, opts: { dataId?: string; type?: string; requestId?: string; firma?: string }) {
  const params = new URLSearchParams();
  if (opts.dataId !== undefined) params.set("data.id", opts.dataId);
  if (opts.type !== undefined) params.set("type", opts.type);
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (opts.requestId !== undefined) headers["x-request-id"] = opts.requestId;
  if (opts.firma !== undefined) headers["x-signature"] = opts.firma;
  const body = JSON.stringify({ action: "order.processed", type: opts.type, data: { id: opts.dataId } });
  return t.fetch(`/mercadopago/webhook?${params}`, { method: "POST", headers, body });
}

const eventos = (t: ReturnType<typeof convexTest>) => t.run((ctx) => ctx.db.query("webhookEvents").collect());

beforeEach(() => {
  vi.stubEnv("MP_WEBHOOK_SECRET", SECRET);
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("S4: Mercado Pago webhook endpoint", () => {
  it("records a signed order notification and answers 200", async () => {
    const t = convexTest(schema, modules);
    const firma = `ts=1704908010,v1=${await hmacHex("id:123456;request-id:req-1;ts:1704908010;")}`;
    const res = await post(t, { dataId: "123456", type: "order", requestId: "req-1", firma });
    expect(res.status).toBe(200);
    const [ev, ...rest] = await eventos(t);
    expect(rest).toEqual([]);
    expect(ev).toMatchObject({
      proveedor: "mercadopago",
      requestId: "req-1",
      tipo: "order",
      recursoId: "123456",
      firmaValida: true,
      intentos: 0,
    });
    expect(["recibido", "procesado", "fallido"]).toContain(ev.estado);
    expect(JSON.parse(ev.payload)).toMatchObject({ data: { id: "123456" } });
  });

  it("L23 d: an uppercase order id signed as received is accepted; the event is recorded and processed", async () => {
    const t = convexTest(schema, modules);
    const firma = `ts=9,v1=${await hmacHex("id:ORDTST01ABC;request-id:req-9;ts:9;")}`;
    const res = await post(t, { dataId: "ORDTST01ABC", type: "order", requestId: "req-9", firma });
    expect(res.status).toBe(200);
    expect((await eventos(t))[0]).toMatchObject({ firmaValida: true, tipo: "order", recursoId: "ORDTST01ABC" });
  });

  it("L23 d: the lowercased id is still accepted as a fallback", async () => {
    const t = convexTest(schema, modules);
    const firma = `ts=9,v1=${await hmacHex("id:ordtst01abc;request-id:req-9;ts:9;")}`;
    const res = await post(t, { dataId: "ORDTST01ABC", type: "order", requestId: "req-9", firma });
    expect(res.status).toBe(200);
    expect((await eventos(t))[0]).toMatchObject({ firmaValida: true, estado: expect.stringMatching(/recibido|procesado|fallido/) });
  });

  it("L23 d: the orders_v2 topic is recorded for processing like order", async () => {
    const t = convexTest(schema, modules);
    const firma = `ts=9,v1=${await hmacHex("id:ORDTST02;request-id:req-9;ts:9;")}`;
    const res = await post(t, { dataId: "ORDTST02", type: "orders_v2", requestId: "req-9", firma });
    expect(res.status).toBe(200);
    expect((await eventos(t))[0]).toMatchObject({ firmaValida: true, tipo: "orders_v2", recursoId: "ORDTST02" });
    expect(["recibido", "procesado", "fallido"]).toContain((await eventos(t))[0].estado);
  });

  it("L23 d: a payment-topic notification (the old Payments API) is signed but ignored, never processed", async () => {
    const t = convexTest(schema, modules);
    const firma = `ts=9,v1=${await hmacHex("id:123456;request-id:req-9;ts:9;")}`;
    const res = await post(t, { dataId: "123456", type: "payment", requestId: "req-9", firma });
    expect(res.status).toBe(200);
    expect((await eventos(t))[0]).toMatchObject({ firmaValida: true, estado: "ignorado", tipo: "payment", intentos: 0 });
  });

  it("R4: an invalid signature is rejected (401) and recorded, never processed", async () => {
    const t = convexTest(schema, modules);
    const firma = `ts=1704908010,v1=${await hmacHex("id:123456;request-id:req-1;ts:1704908010;", "wrong")}`;
    const res = await post(t, { dataId: "123456", type: "order", requestId: "req-1", firma });
    expect(res.status).toBe(401);
    expect(await res.text()).toBe("");
    const evs = await eventos(t);
    expect(evs).toHaveLength(1);
    expect(evs[0]).toMatchObject({ firmaValida: false, estado: "rechazado", recursoId: "123456", intentos: 0 });
    expect(await t.run((ctx) => ctx.db.query("payments").collect())).toEqual([]);
  });

  it("R4: a missing signature header is rejected and recorded", async () => {
    const t = convexTest(schema, modules);
    const res = await post(t, { dataId: "123456", type: "order", requestId: "req-1" });
    expect(res.status).toBe(401);
    expect((await eventos(t))[0]).toMatchObject({ firmaValida: false, estado: "rechazado" });
  });

  it("R4: without a configured secret every notification is rejected", async () => {
    vi.stubEnv("MP_WEBHOOK_SECRET", "");
    const t = convexTest(schema, modules);
    const firma = `ts=1,v1=${await hmacHex("id:1;request-id:r;ts:1;")}`;
    const res = await post(t, { dataId: "1", type: "order", requestId: "r", firma });
    expect(res.status).toBe(401);
    expect((await eventos(t))[0]).toMatchObject({ firmaValida: false, estado: "rechazado" });
  });

  it("a signed notification of another topic is recorded as ignored", async () => {
    const t = convexTest(schema, modules);
    const firma = `ts=5,v1=${await hmacHex("id:77;request-id:r-7;ts:5;")}`;
    const res = await post(t, { dataId: "77", type: "merchant_order", requestId: "r-7", firma });
    expect(res.status).toBe(200);
    expect((await eventos(t))[0]).toMatchObject({ firmaValida: true, estado: "ignorado", tipo: "merchant_order" });
  });

  it("caps what an unsigned call can store", async () => {
    const t = convexTest(schema, modules);
    const res = await t.fetch(`/mercadopago/webhook?data.id=${"9".repeat(500)}&type=${"p".repeat(500)}`, {
      method: "POST",
      headers: { "x-request-id": "r".repeat(500) },
      body: "x".repeat(10000),
    });
    expect(res.status).toBe(401);
    const [ev] = await eventos(t);
    expect(ev.payload).toHaveLength(4000);
    expect(ev.recursoId).toHaveLength(200);
    expect(ev.tipo).toHaveLength(200);
    expect(ev.requestId).toHaveLength(200);
  });

  it("a signed notification without data.id is recorded as ignored", async () => {
    const t = convexTest(schema, modules);
    const firma = `ts=5,v1=${await hmacHex("request-id:r-8;ts:5;")}`;
    const res = await post(t, { type: "order", requestId: "r-8", firma });
    expect(res.status).toBe(200);
    expect((await eventos(t))[0]).toMatchObject({ firmaValida: true, estado: "ignorado" });
  });

  it("only POST is routed", async () => {
    const t = convexTest(schema, modules);
    const res = await t.fetch("/mercadopago/webhook", { method: "GET" });
    expect(res.status).toBe(404);
    expect(await eventos(t)).toEqual([]);
  });
});
