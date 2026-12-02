// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { describe, expect, it } from "vitest";
import type { Id } from "./_generated/dataModel";
import { expectRejectedUnchanged, MSG, setup, type Fixture } from "./_test/access.fixture";
import { cartaDePrueba, type Carta } from "./_test/orders.helper";

/**
 * cuenta-en-vivo T2 (S7 S10 S11): manual collection of a table's whole saldo, and R10 by saldo.
 * pago-en-mesa T3 (ADR-010) changed it: the whole saldo is now ONE session payment (anchored to an order)
 * instead of one payment per order. Partial amounts, parts, annulment: `pagosMesaManual.test.ts`.
 */

type Args = Record<string, unknown>;
const mut = <R = unknown>(name: string) => makeFunctionReference<"mutation", Args, R>(name);
const qry = <R = unknown>(name: string) => makeFunctionReference<"query", Args, R>(name);
type Cuenta = { consumo: number; descuentos: number; pagado: number; enProceso: number; saldo: number; items: { pagado?: boolean }[] };

const api = {
  crearMesas: mut<{ ids: Id<"tables">[] }>("salon:crearMesas"),
  abrir: mut<{ sessionId: Id<"tableSessions"> }>("mesas:abrir"),
  cerrar: mut("mesas:cerrar"),
  enviar: mut<{ id: Id<"orders"> }>("comandas:enviar"),
  cobrar: mut<{ pagos: number; total: number }>("comandas:cobrar"),
  cuentaMozo: qry<Cuenta | null>("comandas:cuenta"),
};

const MSG_SIN_SESION = "La mesa no está abierta.";
const MSG_SIN_SALDO = "La mesa no tiene saldo para cobrar.";
const MSG_EN_PROCESO = "La mesa tiene un pago en proceso: esperá a que se resuelva antes de cobrar.";
const MSG_MOTIVO = "La mesa tiene saldo pendiente: indicá el motivo para cerrarla.";

/** Flan 3.000; Agua 1.500 (in cents). */
async function salon() {
  const f = await setup();
  const c = await cartaDePrueba(f);
  const { ids } = await f.as("dueno").mutation(api.crearMesas, { numeros: [3, 5] });
  const { sessionId } = await f.as("mozo").mutation(api.abrir, { mesaId: ids[0], comensales: 2 });
  return { f, c, mesa3: ids[0], mesa5: ids[1], sessionId };
}

let n = 0;
const enviar = async (f: Fixture, mesaId: Id<"tables">, items: Args[]) =>
  (await f.as("mozo").mutation(api.enviar, { mesaId, clave: `cobro-${String(++n).padStart(6, "0")}-abcdefgh`, items })).id;
const flan = (c: Carta, cantidad = 1) => ({ productId: c.flan, opciones: [], cantidad });
const agua = (c: Carta) => ({ productId: c.agua, opciones: [], cantidad: 1 });

const pagosDe = (f: Fixture) => f.t.run((ctx) => ctx.db.query("payments").collect());
const auditDe = (f: Fixture, accion: string) =>
  f.t.run(async (ctx) => (await ctx.db.query("auditLog").collect()).filter((r) => r.accion === accion));
const cuenta = async (f: Fixture, mesaId: Id<"tables">) => (await f.as("mozo").query(api.cuentaMozo, { mesaId }))!;
const identidad = (b: Cuenta) => expect(b.consumo - b.descuentos).toBe(b.pagado + b.enProceso + b.saldo);
const insertarPago = (f: Fixture, orderId: Id<"orders">, monto: number, estado: "approved" | "pending" | "processing") =>
  f.t.run((ctx) =>
    ctx.db.insert("payments", {
      orderId,
      monto,
      moneda: "ARS",
      medio: estado === "approved" ? "efectivo" : "mercadopago",
      estado,
      idempotencyKey: `k-${Math.random()}`,
      creadoEn: 1,
      actualizadoEn: 1,
    }),
  );

describe("S10: collect the whole saldo, as one session payment", () => {
  it("creates ONE approved session payment for the whole saldo (anchored to the last order), audited, and the bill ends at 0", async () => {
    const { f, c, mesa3, sessionId } = await salon();
    await enviar(f, mesa3, [flan(c)]);
    const b = await enviar(f, mesa3, [agua(c), flan(c, 2)]);
    expect(await f.as("mozo").mutation(api.cobrar, { mesaId: mesa3, medio: "efectivo" })).toEqual({ pagos: 1, total: 1050000 });

    const pagos = await pagosDe(f);
    expect(pagos).toHaveLength(1);
    expect(pagos[0]).toMatchObject({ orderId: b, sessionId, monto: 1050000, medio: "efectivo", estado: "approved", registradoPor: f.users.mozo });
    const filas = await auditDe(f, "payments.register");
    expect(filas).toHaveLength(1);
    expect(filas[0].despues).toEqual({ orderId: b, sessionId, medio: "efectivo", monto: 1050000, estado: "approved" });
    const bill = await cuenta(f, mesa3);
    expect(bill).toMatchObject({ consumo: 1050000, pagado: 1050000, enProceso: 0, saldo: 0 });
    expect(bill.items.every((i) => i.pagado === true)).toBe(true);
    identidad(bill);
  });

  it("accepts transferencia", async () => {
    const { f, c, mesa3 } = await salon();
    await enviar(f, mesa3, [flan(c)]);
    await f.as("mozo").mutation(api.cobrar, { mesaId: mesa3, medio: "transferencia" });
    expect(await pagosDe(f)).toMatchObject([{ medio: "transferencia", monto: 300000 }]);
  });

  it("rejects any other medio, even mercadopago", async () => {
    const { f, c, mesa3 } = await salon();
    await enviar(f, mesa3, [flan(c)]);
    const before = await pagosDe(f);
    await expect(f.as("mozo").mutation(api.cobrar, { mesaId: mesa3, medio: "mercadopago" })).rejects.toBeDefined();
    expect(await pagosDe(f)).toEqual(before);
  });

  it("charges only what is left of the session (partially paid order, paid and cancelled orders) in one payment", async () => {
    const { f, c, mesa3 } = await salon();
    const parcial = await enviar(f, mesa3, [flan(c, 2)]); // 600000
    const pagada = await enviar(f, mesa3, [agua(c)]); // 150000
    const cancelada = await enviar(f, mesa3, [flan(c)]);
    await insertarPago(f, parcial, 100000, "approved");
    await insertarPago(f, pagada, 150000, "approved");
    await f.t.run((ctx) => ctx.db.patch(cancelada, { estado: "cancelado", motivoCancelacion: "error" }));
    await f.as("mozo").mutation(api.cobrar, { mesaId: mesa3, medio: "efectivo" });
    const nuevos = (await pagosDe(f)).filter((p) => p.registradoPor !== undefined);
    expect(nuevos).toHaveLength(1);
    // The anchor is the last order that is not cancelled; the amount is exactly the session saldo.
    expect(nuevos[0]).toMatchObject({ orderId: pagada, monto: 500000, estado: "approved" });
    expect(nuevos[0].sessionId).toBeDefined();
    const bill = await cuenta(f, mesa3);
    expect(bill.saldo).toBe(0);
    identidad(bill);
  });

  it("a voided item is not charged", async () => {
    const { f, c, mesa3 } = await salon();
    const o = await enviar(f, mesa3, [flan(c), agua(c)]);
    await f.t.run(async (ctx) => {
      const item = (await ctx.db.query("orderItems").collect()).find((i) => i.orderId === o && i.precioUnitario === 150000)!;
      await ctx.db.patch(item._id, { anulado: true, motivoAnulacion: "error" });
    });
    await f.as("mozo").mutation(api.cobrar, { mesaId: mesa3, medio: "efectivo" });
    expect(await pagosDe(f)).toMatchObject([{ orderId: o, monto: 300000 }]);
  });

  it("issues no PDF receipt for a mesa payment (nothing scheduled, no recibo)", async () => {
    const { f, c, mesa3 } = await salon();
    await enviar(f, mesa3, [flan(c)]);
    await f.as("mozo").mutation(api.cobrar, { mesaId: mesa3, medio: "efectivo" });
    const programadas = await f.t.run(async (ctx) =>
      (await ctx.db.system.query("_scheduled_functions").collect()).filter((s) => s.name.startsWith("recibos:")),
    );
    expect(programadas).toEqual([]);
    expect(await f.t.run((ctx) => ctx.db.query("recibos").collect())).toEqual([]);
    expect(await f.t.run((ctx) => ctx.db.query("recibosContador").collect())).toEqual([]);
    const [p] = await pagosDe(f);
    expect(p.reciboId).toBeUndefined();
  });
});

describe("S10: rejections leave payments and audit unchanged", () => {
  it("needs payments.register (same error as the other member mutations)", async () => {
    const { f, c, mesa3 } = await salon();
    await enviar(f, mesa3, [flan(c)]);
    await expectRejectedUnchanged(f, () => f.as("cocina").mutation(api.cobrar, { mesaId: mesa3, medio: "efectivo" }), "FORBIDDEN", MSG.noPermission);
  });

  it("a table without an open session is rejected", async () => {
    const { f, mesa5 } = await salon();
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(api.cobrar, { mesaId: mesa5, medio: "efectivo" }), "CONFLICT", MSG_SIN_SESION);
  });

  it("an id that is not a table is not found", async () => {
    const { f, c, mesa3 } = await salon();
    const orderId = await enviar(f, mesa3, [flan(c)]);
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(api.cobrar, { mesaId: orderId, medio: "efectivo" }), "NOT_FOUND");
  });

  it("an open session with nothing to collect is rejected", async () => {
    const { f, mesa3 } = await salon();
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(api.cobrar, { mesaId: mesa3, medio: "efectivo" }), "CONFLICT", MSG_SIN_SALDO);
  });

  it("a second tap does not charge twice", async () => {
    const { f, c, mesa3 } = await salon();
    await enviar(f, mesa3, [flan(c)]);
    await f.as("mozo").mutation(api.cobrar, { mesaId: mesa3, medio: "efectivo" });
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(api.cobrar, { mesaId: mesa3, medio: "transferencia" }), "CONFLICT", MSG_SIN_SALDO);
    expect(await pagosDe(f)).toHaveLength(1);
    expect(await auditDe(f, "payments.register")).toHaveLength(1);
  });

  it("a payment in process on any order rejects the collection", async () => {
    const { f, c, mesa3 } = await salon();
    const a = await enviar(f, mesa3, [flan(c)]);
    await enviar(f, mesa3, [agua(c)]);
    const id = await insertarPago(f, a, 300000, "processing");
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(api.cobrar, { mesaId: mesa3, medio: "efectivo" }), "CONFLICT", MSG_EN_PROCESO);
    await f.t.run((ctx) => ctx.db.patch(id, { estado: "pending" }));
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(api.cobrar, { mesaId: mesa3, medio: "efectivo" }), "CONFLICT", MSG_EN_PROCESO);
  });
});

describe("S10: never charges more than the session saldo", () => {
  it("an order in credit no longer blocks the collection: it takes exactly the session saldo, never more (ADR-010)", async () => {
    const { f, c, mesa3 } = await salon();
    const pagada = await enviar(f, mesa3, [agua(c)]); // 150000, paid, then voided: credit
    await enviar(f, mesa3, [flan(c)]); // 300000 owed
    await insertarPago(f, pagada, 150000, "approved");
    await f.t.run(async (ctx) => {
      const item = (await ctx.db.query("orderItems").collect()).find((i) => i.orderId === pagada)!;
      await ctx.db.patch(item._id, { anulado: true, motivoAnulacion: "error" });
    });
    const bill = await cuenta(f, mesa3);
    expect(bill.saldo).toBe(150000);
    identidad(bill);
    expect(await f.as("mozo").mutation(api.cobrar, { mesaId: mesa3, medio: "efectivo" })).toEqual({ pagos: 1, total: 150000 });
    expect(await pagosDe(f)).toHaveLength(2);
    expect(await auditDe(f, "payments.register")).toHaveLength(1);
    const despues = await cuenta(f, mesa3);
    expect(despues).toMatchObject({ pagado: 300000, saldo: 0 });
    identidad(despues);
  });
});

describe("S7: after collecting, the bill keeps its identity and can grow again", () => {
  it("a new order after collecting makes saldo > 0 and it is collected again", async () => {
    const { f, c, mesa3 } = await salon();
    await enviar(f, mesa3, [flan(c)]);
    await f.as("mozo").mutation(api.cobrar, { mesaId: mesa3, medio: "efectivo" });
    const nueva = await enviar(f, mesa3, [agua(c)]);
    const antes = await cuenta(f, mesa3);
    expect(antes).toMatchObject({ consumo: 450000, pagado: 300000, saldo: 150000 });
    identidad(antes);
    expect(await f.as("mozo").mutation(api.cobrar, { mesaId: mesa3, medio: "transferencia" })).toEqual({ pagos: 1, total: 150000 });
    const pagos = await pagosDe(f);
    expect(pagos).toHaveLength(2);
    expect(pagos.find((p) => p.orderId === nueva)).toMatchObject({ monto: 150000, medio: "transferencia" });
    const despues = await cuenta(f, mesa3);
    expect(despues.saldo).toBe(0);
    identidad(despues);
  });
});

describe("S11 R10: a motivo is asked only when the session saldo is > 0", () => {
  it("saldo > 0 still needs a motivo", async () => {
    const { f, c, mesa3, sessionId } = await salon();
    await enviar(f, mesa3, [flan(c)]);
    // Consumed (listo) items are real balance; unprepared ones are voided on close (S7).
    await f.t.run(async (ctx) => {
      for (const i of await ctx.db.query("orderItems").collect()) await ctx.db.patch(i._id, { estadoPreparacion: "listo" });
    });
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(api.cerrar, { sessionId }), "INVALID_INPUT", MSG_MOTIVO);
    await f.as("mozo").mutation(api.cerrar, { sessionId, motivo: "Se fueron sin pagar" });
    expect((await auditDe(f, "tables.close"))[0].motivo).toBe("Se fueron sin pagar");
  });

  it("a partially paid table still needs a motivo", async () => {
    const { f, c, mesa3, sessionId } = await salon();
    const o = await enviar(f, mesa3, [flan(c)]);
    await insertarPago(f, o, 100, "approved");
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(api.cerrar, { sessionId }), "INVALID_INPUT", MSG_MOTIVO);
  });

  it("after collecting, the table closes without a motivo", async () => {
    const { f, c, mesa3, sessionId } = await salon();
    await enviar(f, mesa3, [flan(c)]);
    await f.as("mozo").mutation(api.cobrar, { mesaId: mesa3, medio: "efectivo" });
    await f.as("mozo").mutation(api.cerrar, { sessionId });
    const [row] = await auditDe(f, "tables.close");
    expect(row.motivo).toBeUndefined();
  });

  it("a table whose only order is cancelled closes without a motivo", async () => {
    const { f, c, mesa3, sessionId } = await salon();
    const o = await enviar(f, mesa3, [flan(c)]);
    await f.t.run((ctx) => ctx.db.patch(o, { estado: "cancelado", motivoCancelacion: "error" }));
    await f.as("mozo").mutation(api.cerrar, { sessionId });
    expect(await auditDe(f, "tables.close")).toHaveLength(1);
  });
});
