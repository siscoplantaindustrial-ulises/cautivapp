// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { expectError, MSG, setup, type Fixture } from "./_test/access.fixture";
import { cartaDePrueba } from "./_test/orders.helper";

/** recibo-pdf T1 (S5 S6 S8 S9 S10 S11 S12): immutable receipts, asserted through public functions. */

type Vista = {
  _id: Id<"recibos">;
  numero: number;
  tipo: "pago" | "devolucion";
  numeroOriginal: number | null;
  emitidoEn: number;
  canal: "takeaway" | "viandas";
  operacion: string;
  medio: string;
  estadoPago: string;
  lineas: Array<{ nombre: string; variantes: string[]; cantidad: number; precioUnitario: number; total: number }>;
  total: number;
  montoDevuelto: number | null;
};

const api = {
  porToken: makeFunctionReference<"query", { token: string }, Vista[] | null>("recibos:porToken"),
  misRecibos: makeFunctionReference<"query", Record<string, never>, Vista[]>("recibos:misRecibos"),
  delPedido: makeFunctionReference<"query", { orderId: Id<"orders"> }, Vista[]>("recibos:delPedido"),
  delPago: makeFunctionReference<"query", { paymentId: Id<"payments"> }, Vista[]>("recibos:delPago"),
  cobrar: makeFunctionReference<"mutation", { orderId: Id<"orders">; medio?: string }, null>("takeawayPanel:entregarYCobrar"),
  cobrarVianda: makeFunctionReference<"mutation", { orderId: Id<"orders">; medio?: string }, null>("viandasPanel:entregarYCobrar"),
  devolver: makeFunctionReference<"mutation", { paymentId: Id<"payments">; monto: number; motivo: string }, { refundId: Id<"refunds"> }>(
    "devoluciones:devolver",
  ),
};

beforeEach(() => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] }));
afterEach(() => vi.useRealTimers());

const correr = (f: Fixture) => f.t.finishAllScheduledFunctions(() => vi.runAllTimers());
const hex = (n: number) => n.toString(16).padStart(32, "0");

async function escenario() {
  const f = await setup();
  const c = await cartaDePrueba(f);
  let n = 0;
  /** A take-away order in `listo` with its items copied as the order flow does. */
  const takeaway = async (opts: { pago?: "al_retirar" | "online"; token?: string } = {}) => {
    n += 1;
    const token = opts.token ?? hex(n);
    return f.t.run(async (ctx) => {
      const orderId = await ctx.db.insert("orders", {
        canal: "takeaway",
        estado: "listo",
        takeAway: { token, nombre: "Ana", telefono: "+541112345678", retiroEn: 1, loAntesPosible: true, pago: opts.pago ?? "al_retirar" },
      });
      const milanesa = await ctx.db.insert("orderItems", {
        orderId,
        productId: c.milanesa,
        nombre: "Milanesa",
        variantes: [{ grupoId: c.punto, grupo: "Punto", opcionId: c.jugosa, opcion: "Jugosa", precioAdicional: 0 }],
        precioUnitario: 850000,
        cantidad: 2,
        sectores: [],
        estadoPreparacion: "listo",
        anulado: false,
      });
      const flan = await ctx.db.insert("orderItems", {
        orderId,
        productId: c.flan,
        nombre: "Flan",
        variantes: [],
        precioUnitario: 300000,
        cantidad: 1,
        sectores: [],
        estadoPreparacion: "listo",
        anulado: false,
      });
      return { orderId, token, milanesa, flan, total: 2000000 };
    });
  };
  const vianda = async (customerId: Id<"customers">, token: string) =>
    f.t.run(async (ctx) => {
      const menuId = await ctx.db.insert("viandaMenus", { fecha: "2026-11-19" });
      const platoId = await ctx.db.insert("viandaPlatos", { menuId, nombre: "Pollo", precio: 500000, cupo: 8, reservados: 1, guarniciones: [], orden: 0 });
      return ctx.db.insert("orders", {
        canal: "vianda",
        estado: "listo",
        vianda: {
          token,
          customerId,
          nombre: "Ana",
          telefono: "+541112345678",
          fecha: "2026-11-19",
          franja: { desde: "12:00", hasta: "13:00" },
          platoId,
          plato: "Pollo",
          guarnicion: "Puré",
          cantidad: 1,
          precioUnitario: 500000,
          pago: "al_retirar",
        },
      });
    });
  const cliente = (key: "sinMembresia" | "mozo") =>
    f.t.run((ctx) =>
      ctx.db.insert("customers", { userId: f.users[key], nombre: key, consentimiento: { version: "v1", fecha: 1 }, actualizadoEn: 1 }),
    );
  /** Manual cobro through the panel, then the scheduled issuing runs. */
  const cobrar = async (orderId: Id<"orders">, medio = "efectivo") => {
    await f.as("dueno").mutation(api.cobrar, { orderId, medio });
    await correr(f);
  };
  const pagos = (orderId: Id<"orders">) =>
    f.t.run((ctx) => ctx.db.query("payments").withIndex("by_order", (q) => q.eq("orderId", orderId)).collect());
  const recibos = () => f.t.run((ctx) => ctx.db.query("recibos").collect());
  const insertarPago = (orderId: Id<"orders">, estado: Doc<"payments">["estado"], extra: Partial<Doc<"payments">> = {}) =>
    f.t.run((ctx) =>
      ctx.db.insert("payments", {
        orderId,
        monto: 2000000,
        moneda: "ARS",
        medio: "mercadopago",
        estado,
        idempotencyKey: `k-${Math.random()}`,
        externalReference: `ref-${Math.random()}`,
        creadoEn: Date.now(),
        actualizadoEn: Date.now(),
        ...extra,
      }),
    );
  /** An online attempt `processing` that Mercado Pago then reports approved (webhook / reconciliation path). */
  const aprobarOnline = async (orderId: Id<"orders">, mpId: string, monto = 2000000) => {
    const paymentId = await insertarPago(orderId, "processing", { monto, mpOrderId: mpId, externalReference: `ref-${mpId}` });
    await f.t.mutation(internal.conciliacion.aplicarConsulta, {
      paymentId,
      pago: { id: mpId, status: "processed", statusDetail: "accredited", monto, moneda: "ARS", externalReference: `ref-${mpId}`, transaccionId: `PAY-${mpId}` },
    });
    await correr(f);
    return paymentId;
  };
  return { f, c, takeaway, vianda, cliente, cobrar, pagos, recibos, insertarPago, aprobarOnline };
}

describe("S5: one correlative sequence across payments and refunds", () => {
  it("numbers receipts 1, 2, 3, ... without gaps, refunds included", async () => {
    const { f, takeaway, cobrar, pagos, recibos } = await escenario();
    const a = await takeaway();
    const b = await takeaway();
    await cobrar(a.orderId);
    const [pagoA] = await pagos(a.orderId);
    await f.as("dueno").mutation(api.devolver, { paymentId: pagoA._id, monto: 500000, motivo: "Error" });
    await correr(f);
    await cobrar(b.orderId, "transferencia");
    const todos = (await recibos()).sort((x, y) => x.numero - y.numero);
    expect(todos.map((r) => [r.numero, r.tipo])).toEqual([
      [1, "pago"],
      [2, "devolucion"],
      [3, "pago"],
    ]);
    expect(await f.t.run((ctx) => ctx.db.query("recibosContador").collect().then((x) => x.map((r) => r.ultimo)))).toEqual([3]);
  });

  it("a manual payment's operation number is its receipt number; an online one's is the Mercado Pago transaction", async () => {
    const { f, takeaway, cobrar, aprobarOnline } = await escenario();
    const manual = await takeaway();
    await cobrar(manual.orderId);
    const online = await takeaway({ pago: "online" });
    await aprobarOnline(online.orderId, "ORD1");
    const [m] = (await f.t.query(api.porToken, { token: manual.token }))!;
    const [o] = (await f.t.query(api.porToken, { token: online.token }))!;
    expect(m).toMatchObject({ numero: 1, operacion: "1", medio: "efectivo", canal: "takeaway", tipo: "pago", estadoPago: "approved", total: 2000000 });
    expect(o).toMatchObject({ numero: 2, operacion: "PAY-ORD1", medio: "mercadopago", canal: "takeaway", total: 2000000 });
    expect(m.lineas).toEqual([
      { nombre: "Milanesa", variantes: ["Punto: Jugosa"], cantidad: 2, precioUnitario: 850000, total: 1700000 },
      { nombre: "Flan", variantes: [], cantidad: 1, precioUnitario: 300000, total: 300000 },
    ]);
  });

  it("a vianda manual cobro from the viandas panel issues a receipt with channel viandas", async () => {
    const { f, vianda, cliente } = await escenario();
    const customerId = await cliente("sinMembresia");
    const orderId = await vianda(customerId, hex(900));
    await f.as("dueno").mutation(api.cobrarVianda, { orderId, medio: "transferencia" });
    await correr(f);
    const [r] = (await f.t.query(api.porToken, { token: hex(900) }))!;
    expect(r).toMatchObject({ canal: "viandas", total: 500000, medio: "transferencia" });
    expect(r.lineas).toEqual([{ nombre: "Pollo", variantes: ["Puré"], cantidad: 1, precioUnitario: 500000, total: 500000 }]);
  });
});

describe("S6: only approved or manually registered payments (and approved refunds)", () => {
  it("issues nothing for created, pending, processing, rejected, expired or cancelled payments", async () => {
    const { f, takeaway, insertarPago, recibos } = await escenario();
    const o = await takeaway();
    for (const estado of ["created", "pending", "processing", "rejected", "expired", "cancelled"] as const) {
      const id = await insertarPago(o.orderId, estado);
      await f.t.mutation(internal.recibos.emitirPago, { recordId: id });
    }
    await f.t.mutation(internal.conciliacion.conciliar, {});
    await correr(f);
    expect(await recibos()).toEqual([]);
    expect(await f.t.run((ctx) => ctx.db.query("recibosContador").collect())).toEqual([]);
  });

  it("issues nothing for a pending or rejected refund", async () => {
    const { f, takeaway, insertarPago, recibos } = await escenario();
    const o = await takeaway();
    const paymentId = await insertarPago(o.orderId, "approved");
    for (const estado of ["pending", "rejected"] as const) {
      const refundId = await f.t.run((ctx) =>
        ctx.db.insert("refunds", { paymentId, monto: 100, motivo: "x", estado, idempotencyKey: `r-${estado}`, registradoPor: f.users.dueno, creadoEn: 1, actualizadoEn: 1 }),
      );
      await f.t.mutation(internal.recibos.emitirDevolucion, { recordId: refundId });
    }
    expect(await recibos()).toEqual([]);
  });

  it("an approved online payment issues its receipt through the approval path", async () => {
    const { takeaway, aprobarOnline, recibos } = await escenario();
    const o = await takeaway({ pago: "online" });
    const paymentId = await aprobarOnline(o.orderId, "ORD7");
    const [r] = await recibos();
    expect(r).toMatchObject({ tipo: "pago", paymentId, orderId: o.orderId, numero: 1 });
  });
});

describe("S8 S11: who can read a receipt", () => {
  it("by token: the order's own receipts; an altered or unknown token is not found (null)", async () => {
    const { f, takeaway, cobrar } = await escenario();
    const a = await takeaway();
    const b = await takeaway();
    await cobrar(a.orderId);
    await cobrar(b.orderId);
    const propios = (await f.t.query(api.porToken, { token: a.token }))!;
    expect(propios.map((r) => r.numero)).toEqual([1]);
    expect((await f.t.query(api.porToken, { token: b.token }))!.map((r) => r.numero)).toEqual([2]);
    const alterado = a.token.slice(0, -1) + (a.token.endsWith("f") ? "e" : "f");
    expect(await f.t.query(api.porToken, { token: alterado })).toBeNull();
    expect(await f.t.query(api.porToken, { token: "" })).toBeNull();
    expect(await f.t.query(api.porToken, { token: "x".repeat(200) })).toBeNull();
  });

  it("an order without payments has no receipts (empty list, not another order's)", async () => {
    const { f, takeaway, cobrar } = await escenario();
    const a = await takeaway();
    const b = await takeaway();
    await cobrar(a.orderId);
    expect(await f.t.query(api.porToken, { token: b.token })).toEqual([]);
  });

  it("misRecibos: the customer who owns the vianda order sees it; another customer sees nothing", async () => {
    const { f, vianda, cliente, insertarPago } = await escenario();
    const ana = await cliente("sinMembresia");
    const otra = await cliente("mozo");
    const orderId = await vianda(ana, hex(901));
    const paymentId = await insertarPago(orderId, "approved", { medio: "efectivo", monto: 500000, externalReference: undefined });
    await f.t.mutation(internal.recibos.emitirPago, { recordId: paymentId });
    expect((await f.as("sinMembresia").query(api.misRecibos, {})).map((r) => r.numero)).toEqual([1]);
    expect(await f.as("mozo").query(api.misRecibos, {})).toEqual([]);
    await expectError(f.as("cocina").query(api.misRecibos, {}), "NOT_FOUND");
    expect(otra).toBeDefined();
  });

  it("staff with payments.register reprint by order and by payment; staff without it and visitors cannot", async () => {
    const { f, takeaway, cobrar, pagos } = await escenario();
    const a = await takeaway();
    await cobrar(a.orderId);
    const [pago] = await pagos(a.orderId);
    expect((await f.as("mozo").query(api.delPedido, { orderId: a.orderId })).map((r) => r.numero)).toEqual([1]);
    expect((await f.as("dueno").query(api.delPago, { paymentId: pago._id })).map((r) => r.numero)).toEqual([1]);
    await expectError(f.as("cocina").query(api.delPedido, { orderId: a.orderId }), "FORBIDDEN", MSG.noPermission);
    await expectError(f.as("sinMembresia").query(api.delPago, { paymentId: pago._id }), "NOT_FOUND");
  });
});

describe("S9: the receipt is a snapshot", () => {
  it("a later price change or a voided item does not alter an issued receipt", async () => {
    const { f, takeaway, cobrar, recibos } = await escenario();
    const a = await takeaway();
    await cobrar(a.orderId);
    const antes = await recibos();
    await f.t.run(async (ctx) => {
      await ctx.db.patch(a.milanesa, { precioUnitario: 990000, nombre: "Milanesa XL" });
      await ctx.db.patch(a.flan, { anulado: true });
      const [p] = await ctx.db.query("products").collect();
      await ctx.db.patch(p._id, { nombre: "Otro" });
    });
    await f.t.mutation(internal.conciliacion.conciliar, {});
    await correr(f);
    expect(await recibos()).toEqual(antes);
    const [r] = (await f.t.query(api.porToken, { token: a.token }))!;
    expect(r.total).toBe(2000000);
    expect(r.lineas.map((l) => [l.nombre, l.precioUnitario, l.total])).toEqual([
      ["Milanesa", 850000, 1700000],
      ["Flan", 300000, 300000],
    ]);
  });

  it("items voided before the cobro are not listed", async () => {
    const { f, takeaway, cobrar } = await escenario();
    const a = await takeaway();
    await f.t.run((ctx) => ctx.db.patch(a.flan, { anulado: true }));
    await cobrar(a.orderId);
    const [r] = (await f.t.query(api.porToken, { token: a.token }))!;
    expect(r.lineas.map((l) => l.nombre)).toEqual(["Milanesa"]);
    expect(r.total).toBe(1700000);
  });
});

describe("S10: a refund produces a new receipt and leaves the original unchanged", () => {
  it("partial then total refund: two new receipts that point at the original; the original row never changes", async () => {
    const { f, takeaway, cobrar, pagos, recibos } = await escenario();
    const a = await takeaway();
    await cobrar(a.orderId);
    const [pago] = await pagos(a.orderId);
    const [original] = await recibos();
    await f.as("dueno").mutation(api.devolver, { paymentId: pago._id, monto: 500000, motivo: "Parcial" });
    await correr(f);
    await f.as("dueno").mutation(api.devolver, { paymentId: pago._id, monto: 1500000, motivo: "Resto" });
    await correr(f);
    const todos = (await recibos()).sort((x, y) => x.numero - y.numero);
    expect(todos).toHaveLength(3);
    expect(todos[0]).toEqual(original);
    expect(todos[1]).toMatchObject({ tipo: "devolucion", reciboOriginalId: original._id, montoDevuelto: 500000, estadoPago: "partially_refunded", total: 2000000 });
    expect(todos[2]).toMatchObject({ tipo: "devolucion", reciboOriginalId: original._id, montoDevuelto: 1500000, estadoPago: "refunded" });
    expect(todos[1].lineas).toEqual(original.lineas);
    const vistas = (await f.t.query(api.porToken, { token: a.token }))!;
    expect(vistas.map((r) => [r.numero, r.tipo, r.numeroOriginal])).toEqual([
      [1, "pago", null],
      [2, "devolucion", 1],
      [3, "devolucion", 1],
    ]);
    expect(vistas[0].estadoPago).toBe("approved");
  });

  it("a Mercado Pago refund confirmed later issues its receipt, with the refund id as operation", async () => {
    const { f, takeaway, aprobarOnline, recibos } = await escenario();
    const o = await takeaway({ pago: "online" });
    const paymentId = await aprobarOnline(o.orderId, "ORD2");
    const refundId = await f.t.run((ctx) =>
      ctx.db.insert("refunds", { paymentId, monto: 2000000, motivo: "x", estado: "pending", idempotencyKey: "r1", registradoPor: f.users.dueno, creadoEn: 1, actualizadoEn: 1 }),
    );
    await f.t.mutation(internal.devoluciones.aprobada, { refundId, mpRefundId: "REF9" });
    await correr(f);
    const todos = (await recibos()).sort((x, y) => x.numero - y.numero);
    expect(todos.map((r) => [r.tipo, r.operacion])).toEqual([
      ["pago", "PAY-ORD2"],
      ["devolucion", "REF9"],
    ]);
  });
});

describe("S12: issuing is idempotent, retried, and never undoes the approval", () => {
  it("issuing twice for the same payment or refund yields one receipt each", async () => {
    const { f, takeaway, cobrar, pagos, recibos } = await escenario();
    const a = await takeaway();
    await cobrar(a.orderId);
    const [pago] = await pagos(a.orderId);
    await f.t.mutation(internal.recibos.emitirPago, { recordId: pago._id });
    const { refundId } = await f.as("dueno").mutation(api.devolver, { paymentId: pago._id, monto: 100, motivo: "x" });
    await f.t.mutation(internal.recibos.emitirDevolucion, { recordId: refundId });
    await f.t.mutation(internal.recibos.emitirDevolucion, { recordId: refundId });
    await correr(f);
    expect((await recibos()).map((r) => r.numero).sort()).toEqual([1, 2]);
  });

  it("the approval stands without a receipt when issuing has not run, and the reconciliation issues it", async () => {
    const { f, takeaway, insertarPago, recibos } = await escenario();
    const o = await takeaway({ pago: "online" });
    const paymentId = await insertarPago(o.orderId, "processing", { mpOrderId: "ORD3", externalReference: "ref-3" });
    await f.t.mutation(internal.conciliacion.aplicarConsulta, {
      paymentId,
      pago: { id: "ORD3", status: "processed", statusDetail: "accredited", monto: 2000000, moneda: "ARS", externalReference: "ref-3", transaccionId: "PAY3" },
    });
    // The scheduled issuing "failed" (never ran): the payment is approved all the same.
    expect((await f.t.run((ctx) => ctx.db.get(paymentId)))!.estado).toBe("approved");
    expect(await recibos()).toEqual([]);
    const resumen = await f.t.mutation(internal.conciliacion.conciliar, {});
    expect(resumen.recibos).toBe(1);
    await correr(f);
    expect((await recibos()).map((r) => r.numero)).toEqual([1]);
    expect((await f.t.run((ctx) => ctx.db.get(paymentId)))!.estado).toBe("approved");
    // Nothing is left to retry.
    expect((await f.t.mutation(internal.conciliacion.conciliar, {})).recibos).toBe(0);
  });

  it("a refund whose payment receipt is still missing issues the payment receipt first", async () => {
    const { f, takeaway, insertarPago, recibos } = await escenario();
    const o = await takeaway();
    const paymentId = await insertarPago(o.orderId, "partially_refunded", { medio: "efectivo", externalReference: undefined });
    const refundId = await f.t.run((ctx) =>
      ctx.db.insert("refunds", { paymentId, monto: 100, motivo: "x", estado: "approved", idempotencyKey: "r2", registradoPor: f.users.dueno, creadoEn: 1, actualizadoEn: 1 }),
    );
    await f.t.mutation(internal.recibos.emitirDevolucion, { recordId: refundId });
    expect((await recibos()).sort((x, y) => x.numero - y.numero).map((r) => [r.numero, r.tipo])).toEqual([
      [1, "pago"],
      [2, "devolucion"],
    ]);
  });
});
