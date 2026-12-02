// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { describe, expect, it } from "vitest";
import type { Id } from "./_generated/dataModel";
import { expectRejectedUnchanged, setup, type Fixture } from "./_test/access.fixture";
import { cartaDePrueba, itemsOf, pedidos, type Carta } from "./_test/orders.helper";

type Args = Record<string, unknown>;
const mut = <R = unknown>(name: string) => makeFunctionReference<"mutation", Args, R>(name);
const qry = <R = unknown>(name: string) => makeFunctionReference<"query", Args, R>(name);

type ItemCuenta =
  | { anulado: true; nombre: string; opciones: string[]; cantidad: number }
  | {
      anulado: false;
      nombre: string;
      opciones: string[];
      cantidad: number;
      precioUnitario: number;
      subtotal: number;
      pagado: boolean;
    };
type Cuenta = {
  items: ItemCuenta[];
  consumo: number;
  descuentos: number;
  pagado: number;
  enProceso: number;
  saldo: number;
  porPersona?: unknown;
};

const api = {
  crearMesas: mut<{ ids: Id<"tables">[] }>("salon:crearMesas"),
  abrir: mut<{ sessionId: Id<"tableSessions"> }>("mesas:abrir"),
  cerrar: mut("mesas:cerrar"),
  solicitar: mut<{ ok: true; token: string }>("mesas:solicitar"),
  aceptar: mut("mesas:aceptar"),
  revocar: mut("mesas:revocar"),
  enviar: mut<{ id: Id<"orders"> }>("comandas:enviar"),
  cuenta: qry<Cuenta | null>("mesas:cuenta"),
  cuentaMozo: qry<Cuenta | null>("comandas:cuenta"),
  crearPersona: mut<{ id: Id<"sessionPersons"> }>("personas:crear"),
  asignar: mut("personas:asignar"),
};

/** Milanesa jugosa + queso = 9.000 (x2 = 18.000); Flan 3.000; Agua 1.500. */
async function salon() {
  const f = await setup();
  const c = await cartaDePrueba(f);
  const { ids } = await f.as("dueno").mutation(api.crearMesas, { numeros: [3, 5] });
  const qr = await f.t.run(async (ctx) => Promise.all(ids.map(async (id) => (await ctx.db.get(id))!.qrId)));
  const { sessionId } = await f.as("mozo").mutation(api.abrir, { mesaId: ids[0], comensales: 2 });
  return { f, c, mesa3: ids[0], mesa5: ids[1], qr3: qr[0], qr5: qr[1], sessionId };
}

let n = 0;
const enviar = async (f: Fixture, mesaId: Id<"tables">, items: Args[]) =>
  (await f.as("mozo").mutation(api.enviar, { mesaId, clave: `envio-${String(++n).padStart(6, "0")}-abcdefgh`, items })).id;

async function comensal(f: Fixture, qrId: string, sessionId: Id<"tableSessions">, dispositivo = "dispositivo-a-0001") {
  const r = await f.t.mutation(api.solicitar, { qrId, dispositivo });
  const acceso = await f.t.run(async (ctx) =>
    (await ctx.db.query("tableAccesses").collect()).find((a) => a.sessionId === sessionId && a.dispositivo === dispositivo && a.estado === "pendiente"),
  );
  await f.as("mozo").mutation(api.aceptar, { accesoId: acceso!._id });
  return { token: r.token, accesoId: acceso!._id };
}

const pago = (
  f: Fixture,
  orderId: Id<"orders">,
  monto: number,
  estado: "approved" | "pending" | "processing" | "refunded" | "partially_refunded" | "rejected" | "created" = "approved",
) =>
  f.t.run((ctx) =>
    ctx.db.insert("payments", {
      orderId,
      monto,
      moneda: "ARS",
      medio: "efectivo",
      estado,
      idempotencyKey: `k-${Math.random()}`,
      externalReference: "ext-ref-secreta",
      mpPaymentId: "mp-pay-secreto",
      registradoPor: f.users.mozo,
      creadoEn: 123456789,
      actualizadoEn: 123456790,
    }),
  );
const devolucion = (f: Fixture, paymentId: Id<"payments">, monto: number, estado: "approved" | "pending" | "rejected" = "approved") =>
  f.t.run((ctx) =>
    ctx.db.insert("refunds", {
      paymentId,
      monto,
      motivo: "error",
      estado,
      idempotencyKey: `r-${Math.random()}`,
      registradoPor: f.users.mozo,
      creadoEn: 1,
      actualizadoEn: 1,
    }),
  );

const milanesa = (c: Carta) => ({ productId: c.milanesa, opciones: [c.jugosa, c.queso], cantidad: 2 });
const flan = (c: Carta) => ({ productId: c.flan, opciones: [], cantidad: 1 });
const agua = (c: Carta) => ({ productId: c.agua, opciones: [], cantidad: 1 });

/** R4 (S7): consumo − descuentos = pagado + enProceso + saldo. */
const identidad = (b: Cuenta) => expect(b.consumo - b.descuentos).toBe(b.pagado + b.enProceso + b.saldo);

describe("S4 R1: solo con acceso válido de la sesión", () => {
  it("returns the bill of the session to a diner with an active access", async () => {
    const { f, c, mesa3, qr3, sessionId } = await salon();
    await enviar(f, mesa3, [flan(c)]);
    const { token } = await comensal(f, qr3, sessionId);
    const b = await f.t.query(api.cuenta, { qrId: qr3, token });
    expect(b).toMatchObject({ consumo: 300000, descuentos: 0, pagado: 0, enProceso: 0, saldo: 300000 });
  });

  it("returns null for a revoked access", async () => {
    const { f, c, mesa3, qr3, sessionId } = await salon();
    await enviar(f, mesa3, [flan(c)]);
    const { token, accesoId } = await comensal(f, qr3, sessionId);
    await f.as("mozo").mutation(api.revocar, { accesoId });
    expect(await f.t.query(api.cuenta, { qrId: qr3, token })).toBeNull();
  });

  it("returns null for a pending access (not accepted yet)", async () => {
    const { f, c, mesa3, qr3 } = await salon();
    await enviar(f, mesa3, [flan(c)]);
    const r = await f.t.mutation(api.solicitar, { qrId: qr3, dispositivo: "dispositivo-p-0001" });
    expect(await f.t.query(api.cuenta, { qrId: qr3, token: r.token })).toBeNull();
  });

  it("returns null for a token of another table", async () => {
    const { f, c, mesa3, mesa5, qr3, qr5, sessionId } = await salon();
    await enviar(f, mesa3, [flan(c)]);
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa5, comensales: 1 });
    const { token } = await comensal(f, qr3, sessionId);
    expect(await f.t.query(api.cuenta, { qrId: qr5, token })).toBeNull();
  });

  it("returns null once the session is closed", async () => {
    const { f, c, mesa3, qr3, sessionId } = await salon();
    await enviar(f, mesa3, [flan(c)]);
    const { token } = await comensal(f, qr3, sessionId);
    await f.as("mozo").mutation(api.cerrar, { sessionId, motivo: "se fueron" });
    expect(await f.t.query(api.cuenta, { qrId: qr3, token })).toBeNull();
  });

  it("returns null for a garbage token and does not take a sessionId", async () => {
    const { f, qr3 } = await salon();
    expect(await f.t.query(api.cuenta, { qrId: qr3, token: "x" })).toBeNull();
    await expect(f.t.query(api.cuenta, { qrId: qr3, token: "x", sessionId: "abc" })).rejects.toThrow();
  });

  it("an open session without orders has an empty bill", async () => {
    const { f, qr3, sessionId } = await salon();
    const { token } = await comensal(f, qr3, sessionId);
    expect(await f.t.query(api.cuenta, { qrId: qr3, token })).toEqual({
      items: [],
      consumo: 0,
      descuentos: 0,
      pagado: 0,
      enProceso: 0,
      saldo: 0,
    });
  });
});

/** pago-por-items T2: the item-level fields of an item nobody has paid or reserved (the whole item is free). */
const nuevos = (falta: number) => ({ itemId: expect.any(String), enProceso: false, falta, libre: { numerador: 1, denominador: 1 } });

describe("S5 R2: totales del servidor sobre los pedidos de la sesión", () => {
  it("sums several orders with name, options, quantity, unit price and subtotal, in send order", async () => {
    const { f, c, mesa3, qr3, sessionId } = await salon();
    await enviar(f, mesa3, [milanesa(c), flan(c)]);
    await enviar(f, mesa3, [agua(c)]);
    const { token } = await comensal(f, qr3, sessionId);
    const b = (await f.t.query(api.cuenta, { qrId: qr3, token }))!;
    expect(b.items).toEqual([
      { ...nuevos(1800000), anulado: false, nombre: "Milanesa", opciones: ["Jugosa", "Queso"], cantidad: 2, precioUnitario: 900000, subtotal: 1800000, descuento: 0, pagado: false },
      { ...nuevos(300000), anulado: false, nombre: "Flan", opciones: [], cantidad: 1, precioUnitario: 300000, subtotal: 300000, descuento: 0, pagado: false },
      { ...nuevos(150000), anulado: false, nombre: "Agua", opciones: [], cantidad: 1, precioUnitario: 150000, subtotal: 150000, descuento: 0, pagado: false },
    ]);
    expect(b).toMatchObject({ consumo: 2250000, descuentos: 0, pagado: 0, enProceso: 0, saldo: 2250000 });
  });

  it("ignores the orders of other sessions and tables", async () => {
    const { f, c, mesa3, mesa5, qr3, sessionId } = await salon();
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa5, comensales: 1 });
    await enviar(f, mesa3, [flan(c)]);
    await enviar(f, mesa5, [agua(c)]);
    const { token } = await comensal(f, qr3, sessionId);
    const b = (await f.t.query(api.cuenta, { qrId: qr3, token }))!;
    expect(b.items.map((i) => i.nombre)).toEqual(["Flan"]);
    expect(b.consumo).toBe(300000);
  });

  it("a cancelled order and a voided item show as voided and do not count", async () => {
    const { f, c, mesa3, qr3, sessionId } = await salon();
    const a = await enviar(f, mesa3, [flan(c), agua(c)]);
    const cancelada = await enviar(f, mesa3, [milanesa(c)]);
    await f.as("encargado").mutation(pedidos.cancelar, { orderId: cancelada, motivo: "error" });
    const agua1 = (await itemsOf(f, a)).find((i) => i.nombre === "Agua")!;
    await f.as("encargado").mutation(pedidos.anularItem, { itemId: agua1._id, motivo: "ya no quiere" });
    const { token } = await comensal(f, qr3, sessionId);
    const b = (await f.t.query(api.cuenta, { qrId: qr3, token }))!;
    expect(b.items.map((i) => [i.nombre, i.anulado])).toEqual([
      ["Flan", false],
      ["Agua", true],
      ["Milanesa", true],
    ]);
    expect(b.consumo).toBe(300000);
    expect(b.saldo).toBe(300000);
  });
});

describe("S12: los anulados van sin monto ni motivo", () => {
  it("a voided item carries only name, options, quantity and the voided mark", async () => {
    const { f, c, mesa3, qr3, sessionId } = await salon();
    const o = await enviar(f, mesa3, [{ ...milanesa(c), notas: "sin sal" }, flan(c)]);
    const m = (await itemsOf(f, o)).find((i) => i.nombre === "Milanesa")!;
    await f.as("encargado").mutation(pedidos.anularItem, { itemId: m._id, motivo: "motivo-interno-xyz" });
    const { token } = await comensal(f, qr3, sessionId);
    const b = (await f.t.query(api.cuenta, { qrId: qr3, token }))!;
    expect(b.items[0]).toEqual({ anulado: true, nombre: "Milanesa", opciones: ["Jugosa", "Queso"], cantidad: 2 });
    const json = JSON.stringify(b);
    expect(json).not.toContain("motivo-interno-xyz");
    expect(json).not.toContain("sin sal");
    expect(json).not.toContain("motivoAnulacion");
  });
});

describe("S7 R4: consumo − descuentos = pagado + en proceso + saldo", () => {
  async function conPedidos() {
    const s = await salon();
    const o1 = await enviar(s.f, s.mesa3, [flan(s.c)]); // 3.000
    const o2 = await enviar(s.f, s.mesa3, [agua(s.c)]); // 1.500
    const { token } = await comensal(s.f, s.qr3, s.sessionId);
    const ver = async () => (await s.f.t.query(api.cuenta, { qrId: s.qr3, token }))!;
    return { ...s, o1, o2, ver };
  }

  it("no payment", async () => {
    const { ver } = await conPedidos();
    const b = await ver();
    expect(b).toMatchObject({ consumo: 450000, pagado: 0, enProceso: 0, saldo: 450000 });
    identidad(b);
  });

  it("a fully paid order marks its items paid; the other stays unpaid (partially paid session)", async () => {
    const { f, o1, ver } = await conPedidos();
    await pago(f, o1, 300000);
    const b = await ver();
    expect(b.items.map((i) => (i.anulado ? null : i.pagado))).toEqual([true, false]);
    expect(b).toMatchObject({ consumo: 450000, pagado: 300000, enProceso: 0, saldo: 150000 });
    identidad(b);
  });

  it("everything paid leaves saldo 0", async () => {
    const { f, o1, o2, ver } = await conPedidos();
    await pago(f, o1, 300000);
    await pago(f, o2, 150000);
    const b = await ver();
    expect(b).toMatchObject({ pagado: 450000, enProceso: 0, saldo: 0 });
    expect(b.items.every((i) => !i.anulado && i.pagado)).toBe(true);
    identidad(b);
  });

  it("a refund lowers pagado and raises saldo; a fully refunded order is not marked paid", async () => {
    const { f, o1, o2, ver } = await conPedidos();
    const p1 = await pago(f, o1, 300000, "partially_refunded");
    await devolucion(f, p1, 100000);
    const p2 = await pago(f, o2, 150000, "refunded");
    await devolucion(f, p2, 150000);
    const b = await ver();
    expect(b).toMatchObject({ consumo: 450000, pagado: 200000, enProceso: 0, saldo: 250000 });
    expect(b.items.map((i) => (i.anulado ? null : i.pagado))).toEqual([false, false]);
    identidad(b);
  });

  it("a rejected refund does not count", async () => {
    const { f, o1, ver } = await conPedidos();
    const p1 = await pago(f, o1, 300000);
    await devolucion(f, p1, 100000, "rejected");
    const b = await ver();
    expect(b).toMatchObject({ pagado: 300000, saldo: 150000 });
    identidad(b);
  });

  it("a payment in process counts as enProceso, not as pagado nor saldo; the item is not paid", async () => {
    const { f, o1, o2, ver } = await conPedidos();
    await pago(f, o1, 300000, "pending");
    await pago(f, o2, 150000, "processing");
    const b = await ver();
    expect(b).toMatchObject({ pagado: 0, enProceso: 450000, saldo: 0 });
    expect(b.items.every((i) => !i.anulado && !i.pagado)).toBe(true);
    identidad(b);
  });

  it("rejected, created and other non-collected payments do not count", async () => {
    const { f, o1, ver } = await conPedidos();
    await pago(f, o1, 300000, "rejected");
    await pago(f, o1, 300000, "created");
    const b = await ver();
    expect(b).toMatchObject({ pagado: 0, enProceso: 0, saldo: 450000 });
    identidad(b);
  });

  it("a voided item and a cancelled order lower consumo; saldo follows", async () => {
    const { f, o1, o2, ver } = await conPedidos();
    await pago(f, o1, 300000);
    await f.as("encargado").mutation(pedidos.cancelar, { orderId: o2, motivo: "error" });
    const b = await ver();
    expect(b).toMatchObject({ consumo: 300000, pagado: 300000, enProceso: 0, saldo: 0 });
    identidad(b);
    const [item] = await itemsOf(f, o1);
    // Voiding a paid item is rejected by the mutation; the data can still be there (e.g. a refund flow), so patch it.
    await f.t.run((ctx) => ctx.db.patch(item._id, { anulado: true }));
    const c = await ver();
    expect(c).toMatchObject({ consumo: 0, pagado: 300000, saldo: -300000 });
    identidad(c);
  });
});

describe("S9: el personal que vende ve la misma cuenta", () => {
  it("returns the same bill for the table to mozo, encargado and dueño; the kitchen is denied (roles-y-acceso S8)", async () => {
    const { f, c, mesa3, qr3, sessionId } = await salon();
    const o = await enviar(f, mesa3, [flan(c), agua(c)]);
    await pago(f, o, 450000);
    const { token } = await comensal(f, qr3, sessionId);
    const dinner = await f.t.query(api.cuenta, { qrId: qr3, token });
    for (const rol of ["mozo", "encargado", "dueno"] as const) {
      expect(await f.as(rol).query(api.cuentaMozo, { mesaId: mesa3 })).toEqual(dinner);
    }
    await expectRejectedUnchanged(f, () => f.as("cocina").query(api.cuentaMozo, { mesaId: mesa3 }), "FORBIDDEN", "No tenés permiso para esto");
  });

  it("returns null for a table without an open session, a foreign id or a malformed id", async () => {
    const { f, mesa5, sessionId, mesa3 } = await salon();
    expect(await f.as("mozo").query(api.cuentaMozo, { mesaId: mesa5 })).toBeNull();
    expect(await f.as("mozo").query(api.cuentaMozo, { mesaId: "no-es-un-id" })).toBeNull();
    await f.as("mozo").mutation(api.cerrar, { sessionId, motivo: "fin" });
    expect(await f.as("mozo").query(api.cuentaMozo, { mesaId: mesa3 })).toBeNull();
  });

  it("denies a deactivated member and a user without membership", async () => {
    const { f, mesa3 } = await salon();
    await expectRejectedUnchanged(f, () => f.as("desactivado").query(api.cuentaMozo, { mesaId: mesa3 }), "NOT_FOUND");
    await expectRejectedUnchanged(f, () => f.as("sinMembresia").query(api.cuentaMozo, { mesaId: mesa3 }), "NOT_FOUND");
  });
});

describe("S6 R3: sin datos de quién pagó", () => {
  it("the response carries no payer, payment or access data", async () => {
    const { f, c, mesa3, qr3, sessionId } = await salon();
    const o = await enviar(f, mesa3, [flan(c)]);
    const p = await pago(f, o, 300000, "partially_refunded");
    await devolucion(f, p, 100000);
    await pago(f, o, 50000, "pending");
    const { token } = await comensal(f, qr3, sessionId);
    const pagoFila = await f.t.run((ctx) => ctx.db.get(p));
    const acceso = await f.t.run(async (ctx) => (await ctx.db.query("tableAccesses").collect())[0]);
    const valores = [
      f.users.mozo,
      pagoFila!.idempotencyKey,
      acceso.tokenHash,
      acceso.dispositivo,
      token,
      "ext-ref-secreta",
      "mp-pay-secreto",
      "123456789",
      String(p),
    ];
    const claves = ["registradoPor", "externalReference", "mpPaymentId", "mpOrderId", "mpTransaccionId", "reciboId", "medio", "creadoEn", "actualizadoEn", "dispositivo", "tokenHash", "userId", "creadoPor", "paymentId", "orderId", "efectivo"];
    for (const respuesta of [await f.t.query(api.cuenta, { qrId: qr3, token }), await f.as("mozo").query(api.cuentaMozo, { mesaId: mesa3 })]) {
      const json = JSON.stringify(respuesta);
      expect(json).not.toBe("null");
      for (const k of claves) expect(json, k).not.toContain(k);
      for (const val of valores) expect(json, String(val)).not.toContain(String(val));
    }
  });
});

describe("pago-por-items S4 R3: el reparto por persona tampoco trae quién pagó", () => {
  it("the bill grouped by person carries no payer, payment or access data", async () => {
    const { f, c, mesa3, qr3, sessionId } = await salon();
    const o = await enviar(f, mesa3, [flan(c), agua(c)]);
    const ana = (await f.as("mozo").mutation(api.crearPersona, { mesaId: mesa3, nombre: "Ana" })).id;
    await f.as("mozo").mutation(api.crearPersona, { mesaId: mesa3, nombre: "Beto" });
    const [it] = await itemsOf(f, o);
    await f.as("mozo").mutation(api.asignar, { mesaId: mesa3, itemId: it._id, personaIds: [ana] });
    const p = await pago(f, o, 300000, "partially_refunded");
    await devolucion(f, p, 100000);
    await pago(f, o, 50000, "pending");
    const { token } = await comensal(f, qr3, sessionId);
    const pagoFila = await f.t.run((ctx) => ctx.db.get(p));
    const acceso = await f.t.run(async (ctx) => (await ctx.db.query("tableAccesses").collect())[0]);
    const valores = [f.users.mozo, pagoFila!.idempotencyKey, acceso.tokenHash, acceso.dispositivo, token, "ext-ref-secreta", "mp-pay-secreto", "123456789", String(p), String(o), String(sessionId)];
    const claves = ["registradoPor", "externalReference", "mpPaymentId", "mpOrderId", "mpTransaccionId", "reciboId", "medio", "creadoEn", "actualizadoEn", "dispositivo", "tokenHash", "userId", "creadoPor", "paymentId", "orderId", "sessionId", "accesoId", "efectivo"];
    for (const respuesta of [await f.t.query(api.cuenta, { qrId: qr3, token }), await f.as("mozo").query(api.cuentaMozo, { mesaId: mesa3 })]) {
      expect(respuesta!.porPersona, "porPersona").toBeDefined();
      const json = JSON.stringify(respuesta);
      for (const k of claves) expect(json, k).not.toContain(k);
      for (const val of valores) expect(json, String(val)).not.toContain(String(val));
    }
  });
});
