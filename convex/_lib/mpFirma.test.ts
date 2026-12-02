import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { firmaValida } from "./mpFirma";

const SECRET = "test-webhook-secret";
const hmac = (manifest: string, secret = SECRET) => createHmac("sha256", secret).update(manifest).digest("hex");

describe("S4 R4: Mercado Pago webhook signature (x-signature)", () => {
  it("accepts ts + v1 = HMAC-SHA256 of 'id:<data.id>;request-id:<x-request-id>;ts:<ts>;'", async () => {
    const v1 = hmac("id:123456;request-id:req-1;ts:1704908010;");
    expect(
      await firmaValida({ xSignature: `ts=1704908010,v1=${v1}`, xRequestId: "req-1", dataId: "123456", secret: SECRET }),
    ).toBe(true);
  });

  it("tolerates spaces and key order in the header", async () => {
    const v1 = hmac("id:123456;request-id:req-1;ts:1704908010;");
    expect(
      await firmaValida({ xSignature: ` v1=${v1} , ts=1704908010 `, xRequestId: "req-1", dataId: "123456", secret: SECRET }),
    ).toBe(true);
  });

  it("lowercases an alphanumeric data.id before signing", async () => {
    const v1 = hmac("id:abc123;request-id:req-1;ts:1;");
    expect(await firmaValida({ xSignature: `ts=1,v1=${v1}`, xRequestId: "req-1", dataId: "ABC123", secret: SECRET })).toBe(true);
  });

  it("omits the pairs whose value is missing", async () => {
    const v1 = hmac("id:123;ts:1;");
    expect(await firmaValida({ xSignature: `ts=1,v1=${v1}`, xRequestId: null, dataId: "123", secret: SECRET })).toBe(true);
  });

  it("rejects a tampered hash, another id, another request id or another secret", async () => {
    const v1 = hmac("id:123456;request-id:req-1;ts:1704908010;");
    const base = { xSignature: `ts=1704908010,v1=${v1}`, xRequestId: "req-1", dataId: "123456", secret: SECRET };
    expect(await firmaValida({ ...base, xSignature: `ts=1704908010,v1=${v1.replace(/.$/, (c) => (c === "0" ? "1" : "0"))}` })).toBe(false);
    expect(await firmaValida({ ...base, dataId: "999" })).toBe(false);
    expect(await firmaValida({ ...base, xRequestId: "req-2" })).toBe(false);
    expect(await firmaValida({ ...base, xSignature: `ts=1704908011,v1=${v1}` })).toBe(false);
    expect(await firmaValida({ ...base, secret: "other" })).toBe(false);
  });

  it("rejects a missing or malformed header and an empty secret", async () => {
    const v1 = hmac("id:1;ts:1;");
    const base = { xRequestId: null, dataId: "1", secret: SECRET };
    expect(await firmaValida({ ...base, xSignature: null })).toBe(false);
    expect(await firmaValida({ ...base, xSignature: "" })).toBe(false);
    expect(await firmaValida({ ...base, xSignature: `v1=${v1}` })).toBe(false);
    expect(await firmaValida({ ...base, xSignature: "ts=1" })).toBe(false);
    expect(await firmaValida({ ...base, xSignature: `ts=abc,v1=${v1}` })).toBe(false);
    expect(await firmaValida({ ...base, xSignature: `ts=1,v1=${v1}`, secret: "" })).toBe(false);
  });
});

describe("L23 d: data.id as received first, lowercased as fallback", () => {
  it("accepts a signature over the raw-case data.id (sdk-nodejs: uppercase dataId is preserved in HMAC)", async () => {
    const v1 = hmac("id:ORDTST01;request-id:req-1;ts:1;");
    expect(await firmaValida({ xSignature: `ts=1,v1=${v1}`, xRequestId: "req-1", dataId: "ORDTST01", secret: SECRET })).toBe(true);
  });

  it("still accepts the lowercased id (sdk-php), and rejects a signature over a differently cased id", async () => {
    const bajo = hmac("id:ordtst01;request-id:req-1;ts:1;");
    expect(await firmaValida({ xSignature: `ts=1,v1=${bajo}`, xRequestId: "req-1", dataId: "ORDTST01", secret: SECRET })).toBe(true);
    const mixto = hmac("id:OrdTST01;request-id:req-1;ts:1;");
    expect(await firmaValida({ xSignature: `ts=1,v1=${mixto}`, xRequestId: "req-1", dataId: "ORDTST01", secret: SECRET })).toBe(false);
  });

  it("neither form passes without the right secret", async () => {
    const v1 = hmac("id:ORDTST01;request-id:req-1;ts:1;", "other");
    expect(await firmaValida({ xSignature: `ts=1,v1=${v1}`, xRequestId: "req-1", dataId: "ORDTST01", secret: SECRET })).toBe(false);
  });
});
