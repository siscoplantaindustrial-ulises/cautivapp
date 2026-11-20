// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { PAGO_MSG } from "./_lib/pagos";
import { expectRejectedUnchanged, MSG, setup } from "./_test/access.fixture";
import { cartaDePrueba, pedidos } from "./_test/orders.helper";

const fn = {
  lista: makeFunctionReference<"query">("devoluciones:lista"),
  devolver: makeFunctionReference<"mutation", Record<string, unknown>, { refundId: Id<"refunds"> }>("devoluciones:devolver"),
};

type Llamada = { url: string; method: string; headers: Record<string, string>; body: Record<string, unknown> | null };
let llamadas: Llamada[];
const REEMBOLSO = { id: "ORDTST5551234", status: "processed", status_detail: "partially_refunded", transactions: { refunds: [{ id: "REF777" }] } };
/** Mercado Pago stub (Orders API): `respuesta` answers the refund POST, `consulta` the order GET; a number is an HTTP status, "red" a network failure. */
function stubMp(respuesta: Record<string, unknown> | number | "red" = REEMBOLSO, consulta: Record<string, unknown> | number = 404) {
  llamadas = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      llamadas.push({
        url,
        method: init.method ?? "GET",
        headers: init.headers as Record<string, string>,
        body: init.body ? JSON.parse(init.body as string) : null,
      });
      const r = (init.method ?? "GET") === "GET" ? consulta : respuesta;
      if (r === "red") throw new TypeError("fetch failed");
      if (typeof r === "number") return new Response(null, { status: r });
      return Response.json(r);
    }),
  );
}

beforeEach(() => {
  vi.useFakeTimers(); // scheduled functions run only when a test calls them
  vi.stubEnv("MP_ACCESS_TOKEN", "TEST-secret-token");
  stubMp();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

type Opciones = { medio?: Doc<"payments">["medio"]; estado?: Doc<"payments">["estado"]; monto?: number; mp?: boolean; revision?: boolean; tx?: boolean; soloOrden?: boolean };

async function conPago(x: Opciones = {}) {
  const f = await setup();
  const c = await cartaDePrueba(f);
  const { id: orderId } = await f.as("dueno").mutation(pedidos.crear, { canal: "mesa", items: [{ productId: c.agua, opciones: [], cantidad: 1 }] });
  const medio = x.medio ?? "efectivo";
  const paymentId = await f.t.run((ctx) =>
    ctx.db.insert("payments", {
      orderId,
      monto: x.monto ?? 10000,
      moneda: "ARS",
      medio,
      estado: x.estado ?? "approved",
      idempotencyKey: "secret-idem",
      externalReference: "secret-ref",
      checkoutUrl: "https://mp.test/secret-checkout",
      mpPaymentId: x.mp === false || x.soloOrden ? undefined : medio === "mercadopago" ? "ORDTST5551234" : undefined,
      mpOrderId: x.mp === false || medio !== "mercadopago" ? undefined : "ORDTST5551234",
      mpTransaccionId: x.mp === false || x.tx === false || medio !== "mercadopago" ? undefined : "PAYTST1",
      revision: x.revision ? { motivo: "Monto distinto", en: 1 } : undefined,
      registradoPor: medio === "mercadopago" ? undefined : f.users.encargado,
      creadoEn: 1,
      actualizadoEn: 1,
    }),
  );
  const pago = () => f.t.run((ctx) => ctx.db.get(paymentId));
  const refunds = () => f.t.run((ctx) => ctx.db.query("refunds").collect());
  const pagos = () => f.t.run((ctx) => ctx.db.query("payments").collect());
  const enviar = (recordId: Id<"refunds">) => f.t.action(internal.devoluciones.enviar, { recordId });
  const devolver = (monto: number, motivo = "Error de cobro") => f.as("encargado").mutation(fn.devolver, { paymentId, monto, motivo });
  return { f, paymentId, pago, refunds, pagos, enviar, devolver };
}

describe("S7: refunds of a manual payment", () => {
  it("a partial then the total refund: partially_refunded then refunded; rows reference the payment; nothing is deleted", async () => {
    const { paymentId, pago, refunds, devolver, f } = await conPago();
    await devolver(4000, "Plato frío");
    expect((await pago())!.estado).toBe("partially_refunded");
    await devolver(6000, "Cliente se fue");
    const p = (await pago())!;
    expect(p.estado).toBe("refunded");
    expect(p.monto).toBe(10000);
    const rows = await refunds();
    expect(rows.map((r) => [r.paymentId, r.monto, r.motivo, r.estado, r.registradoPor])).toEqual([
      [paymentId, 4000, "Plato frío", "approved", f.users.encargado],
      [paymentId, 6000, "Cliente se fue", "approved", f.users.encargado],
    ]);
    expect(rows[0]!.idempotencyKey).not.toBe(rows[1]!.idempotencyKey);
  });

  it("a single total refund goes approved to refunded", async () => {
    const { pago, devolver } = await conPago();
    await devolver(10000);
    expect((await pago())!.estado).toBe("refunded");
  });

  it("R7: a refund over what was collected is rejected with the message and nothing is stored", async () => {
    const { f, pagos, refunds, devolver } = await conPago();
    await devolver(7000);
    const antes = { pagos: await pagos(), refunds: await refunds() };
    await expectRejectedUnchanged(f, () => devolver(3001), "CONFLICT", PAGO_MSG.devolucionExcede);
    expect({ pagos: await pagos(), refunds: await refunds() }).toEqual(antes);
  });

  it("amounts must be positive integers and the motivo is required", async () => {
    const { f, pagos, refunds, devolver } = await conPago();
    const antes = await pagos();
    for (const monto of [0, -5, 10.5]) {
      await expectRejectedUnchanged(f, () => devolver(monto), "INVALID_INPUT", PAGO_MSG.monto);
    }
    await expectRejectedUnchanged(f, () => devolver(100, "   "), "INVALID_INPUT", "Indicá el motivo.");
    expect(await pagos()).toEqual(antes);
    expect(await refunds()).toEqual([]);
  });

  it("a payment that is not approved (or already refunded) cannot be refunded", async () => {
    for (const estado of ["created", "pending", "processing", "rejected", "expired", "cancelled", "refunded"] as const) {
      const { f, refunds, devolver } = await conPago({ estado });
      await expectRejectedUnchanged(f, () => devolver(100), "INVALID_TRANSITION");
      expect(await refunds()).toEqual([]);
    }
  });

  it("only holders of payments.refund can refund or list", async () => {
    const { f, paymentId, refunds, pago } = await conPago();
    for (const quien of ["mozo", "cocina"] as const) {
      await expectRejectedUnchanged(f, () => f.as(quien).mutation(fn.devolver, { paymentId, monto: 100, motivo: "x" }), "FORBIDDEN", MSG.noPermission);
      await expectRejectedUnchanged(f, () => f.as(quien).query(fn.lista, {}), "FORBIDDEN", MSG.noPermission);
    }
    expect(await refunds()).toEqual([]);
    expect((await pago())!.estado).toBe("approved");
  });

  it("is audited as payments.refund with its motivo, entity and the actor", async () => {
    const { f, paymentId, devolver } = await conPago();
    await devolver(2500, "Plato frío");
    const rows = (await f.t.run((ctx) => ctx.db.query("auditLog").collect())).filter((r) => r.accion === "payments.refund");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ entidad: "payments", entidadId: paymentId, motivo: "Plato frío", userId: f.users.encargado });
  });

  it("refunding leaves the revision flag of the payment as it was", async () => {
    const { pago, devolver } = await conPago({ revision: true });
    await devolver(1000);
    expect((await pago())!.revision).toEqual({ motivo: "Monto distinto", en: 1 });
  });
});

describe("S7: refunds of a Mercado Pago payment", () => {
  it("is created pending, reserves its amount, and the sender calls the Orders API once with the refund's key (partial: names the transaction)", async () => {
    const { f, refunds, pago, devolver, enviar } = await conPago({ medio: "mercadopago" });
    const { refundId } = await devolver(4000);
    let [r] = await refunds();
    expect(r).toMatchObject({ estado: "pending", monto: 4000 });
    expect((await pago())!.estado).toBe("approved"); // moves only when Mercado Pago confirms
    // The reservation: the remainder is 6.000.
    await expectRejectedUnchanged(f, () => devolver(6001), "CONFLICT", PAGO_MSG.devolucionExcede);

    await enviar(refundId);
    expect(llamadas).toHaveLength(1);
    expect(llamadas[0]).toMatchObject({
      url: "https://api.mercadopago.com/v1/orders/ORDTST5551234/refund",
      method: "POST",
      body: { transactions: [{ id: "PAYTST1", amount: "40.00" }] },
    });
    expect(llamadas[0]!.headers["X-Idempotency-Key"]).toBe(r!.idempotencyKey);
    [r] = await refunds();
    expect(r).toMatchObject({ estado: "approved", mpRefundId: "REF777" });
    expect((await pago())!.estado).toBe("partially_refunded");
    // A second send is a no-op (idempotent).
    await enviar(refundId);
    expect(llamadas).toHaveLength(1);
  });

  it("the full amount sends an empty body (whole order) and approves the payment as refunded", async () => {
    stubMp({ id: "ORDTST5551234", status: "refunded", transactions: { refunds: [{ id: "REF778" }] } });
    const { refunds, pago, devolver, enviar } = await conPago({ medio: "mercadopago" });
    const { refundId } = await devolver(10000);
    await enviar(refundId);
    expect(llamadas).toHaveLength(1);
    expect(llamadas[0]).toMatchObject({ url: "https://api.mercadopago.com/v1/orders/ORDTST5551234/refund", method: "POST", body: null });
    expect((await refunds())[0]).toMatchObject({ estado: "approved", mpRefundId: "REF778" });
    expect((await refunds())[0]!.estado).toBe("approved");
    expect((await pago())!.estado).toBe("refunded");
  });

  it("a definitive 4xx rejection marks it rejected with an error and releases the amount", async () => {
    stubMp(400);
    const { refunds, pago, devolver, enviar } = await conPago({ medio: "mercadopago" });
    const { refundId } = await devolver(10000);
    await enviar(refundId);
    const [r] = await refunds();
    expect(r).toMatchObject({ estado: "rejected" });
    expect(r!.error).toContain("400");
    expect(r!.error).not.toContain("TEST-secret-token");
    expect((await pago())!.estado).toBe("approved");
    stubMp();
    const otra = await devolver(10000); // the reservation was released
    await enviar(otra.refundId);
    expect((await pago())!.estado).toBe("refunded");
  });

  it.each([
    ["a 5xx", 503],
    ["a 429", 429],
    // The request may have reached Mercado Pago (same key in flight) or the token is wrong:
    // releasing the amount could refund twice, so the refund stays pending for T7.
    ["a 409", 409],
    ["a 401", 401],
    ["a 403", 403],
    ["a network failure", "red"],
  ] as const)("%s keeps it pending with the error and intentos + 1 (never the token)", async (_nombre, respuesta) => {
    stubMp(respuesta);
    const { refunds, pago, devolver, enviar, f } = await conPago({ medio: "mercadopago" });
    const { refundId } = await devolver(4000);
    await enviar(refundId);
    let [r] = await refunds();
    expect(r).toMatchObject({ estado: "pending", intentos: 1 });
    expect(r!.error).toBeTruthy();
    expect(r!.error).not.toContain("TEST-secret-token");
    expect((await pago())!.estado).toBe("approved");
    await enviar(refundId);
    [r] = await refunds();
    expect(r!.intentos).toBe(2);
    // Still reserving its amount.
    await expectRejectedUnchanged(f, () => devolver(6001), "CONFLICT", PAGO_MSG.devolucionExcede);
  });

  it("L23 f: a partial refund of a payment without its transaction reads the order first, then refunds that transaction", async () => {
    stubMp(REEMBOLSO, { id: "ORDTST5551234", status: "processed", status_detail: "accredited", total_amount: "100.00", currency: "ARS", transactions: { payments: [{ id: "PAYREAD", status: "processed" }] } });
    const { refunds, pago, devolver, enviar } = await conPago({ medio: "mercadopago", tx: false });
    const { refundId } = await devolver(4000);
    await enviar(refundId);
    expect(llamadas.map((l) => `${l.method} ${l.url}`)).toEqual([
      "GET https://api.mercadopago.com/v1/orders/ORDTST5551234",
      "POST https://api.mercadopago.com/v1/orders/ORDTST5551234/refund",
    ]);
    expect(llamadas[1]!.body).toEqual({ transactions: [{ id: "PAYREAD", amount: "40.00" }] });
    expect((await refunds())[0]).toMatchObject({ estado: "approved" });
    expect((await pago())!.estado).toBe("partially_refunded");
  });

  it("L23 f: a partial refund whose transaction cannot be found stays pending with the error; nothing is refunded", async () => {
    stubMp(REEMBOLSO, { id: "ORDTST5551234", status: "created", total_amount: "100.00", currency: "ARS" });
    const { refunds, pago, devolver, enviar } = await conPago({ medio: "mercadopago", tx: false });
    const { refundId } = await devolver(4000);
    await enviar(refundId);
    expect(llamadas.map((l) => l.method)).toEqual(["GET"]);
    const [r] = await refunds();
    expect(r).toMatchObject({ estado: "pending", intentos: 1 });
    expect(r!.error).toMatch(/transacci/i);
    expect((await pago())!.estado).toBe("approved");
    // The order read failing leaves it pending too.
    stubMp(REEMBOLSO, 503);
    await enviar(refundId);
    expect((await refunds())[0]).toMatchObject({ estado: "pending", intentos: 2 });
    expect(llamadas.map((l) => l.method)).toEqual(["GET"]);
  });

  it("L23 f: a payment known only by its mpOrderId (no mpPaymentId) is refunded through that order", async () => {
    stubMp();
    const { refunds, devolver, enviar } = await conPago({ medio: "mercadopago", soloOrden: true });
    const { refundId } = await devolver(4000);
    await enviar(refundId);
    expect(llamadas[0]!.url).toBe("https://api.mercadopago.com/v1/orders/ORDTST5551234/refund");
    expect((await refunds())[0]!.estado).toBe("approved");
  });

  it("an order refunded in MP with a 409 (order_already_refunded) stays pending, as every 409", async () => {
    stubMp(409);
    const { refunds, devolver, enviar } = await conPago({ medio: "mercadopago" });
    const { refundId } = await devolver(10000);
    await enviar(refundId);
    expect((await refunds())[0]).toMatchObject({ estado: "pending", intentos: 1 });
  });

  it("without MP_ACCESS_TOKEN it stays pending with an error and does not call the API", async () => {
    vi.stubEnv("MP_ACCESS_TOKEN", "");
    const { refunds, devolver, enviar } = await conPago({ medio: "mercadopago" });
    const { refundId } = await devolver(4000);
    await enviar(refundId);
    const [r] = await refunds();
    expect(r).toMatchObject({ estado: "pending", intentos: 1, error: "MP_ACCESS_TOKEN no está configurado." });
    expect(llamadas).toEqual([]);
  });

  it("a Mercado Pago payment without its Mercado Pago id cannot be refunded", async () => {
    const { f, refunds, devolver } = await conPago({ medio: "mercadopago", mp: false });
    await expectRejectedUnchanged(f, () => devolver(100), "CONFLICT", "Este pago no tiene un id de Mercado Pago para devolverlo.");
    expect(await refunds()).toEqual([]);
  });
});

describe("S7: the panel list", () => {
  it("lists payments with their refunds, review first, and never exposes secrets", async () => {
    const { f, devolver, paymentId } = await conPago({ revision: true });
    await devolver(2000, "Plato frío");
    const otro = await f.t.run(async (ctx) => {
      const { orderId } = (await ctx.db.get(paymentId))!;
      return ctx.db.insert("payments", { orderId, monto: 500, moneda: "ARS", medio: "efectivo", estado: "approved", idempotencyKey: "k2", creadoEn: 5, actualizadoEn: 5 });
    });
    const lista = await f.as("encargado").query(fn.lista, {});
    expect(lista.map((p: { _id: string }) => p._id)).toEqual([paymentId, otro]);
    expect(lista[0]).toMatchObject({
      medio: "efectivo",
      monto: 10000,
      estado: "partially_refunded",
      revision: "Monto distinto",
      registradoPor: "encargado",
      devuelto: 2000,
      puedeDevolver: true,
      pedido: { canal: "mesa", cliente: "Pedido de mesa" },
      devoluciones: [{ monto: 2000, motivo: "Plato frío", estado: "approved" }],
    });
    expect(lista[1].revision).toBeNull();
    const texto = JSON.stringify(lista);
    for (const secreto of ["secret-idem", "secret-ref", "secret-checkout", "idempotencyKey", "externalReference", "checkoutUrl"]) {
      expect(texto).not.toContain(secreto);
    }
  });

  it("does not list open attempts that have no review flag", async () => {
    const { f } = await conPago({ estado: "pending" });
    expect(await f.as("encargado").query(fn.lista, {})).toEqual([]);
  });
});
