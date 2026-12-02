// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Doc, Id } from "./_generated/dataModel";
import { MSG, expectRejectedUnchanged, setup, type Fixture, type UserKey } from "./_test/access.fixture";
import { auditRows } from "./_test/carta.helper";
import { cartaDePrueba, getOrder, itemsOf, ordersOf, pedidos } from "./_test/orders.helper";

type Entrada = {
  _id: Id<"orders">;
  estado: string;
  nombre: string;
  telefono: string;
  retiroEn: number;
  loAntesPosible: boolean;
  creadoEn: number;
  revision: boolean;
  items: Array<{ nombre: string; variantes: string[]; cantidad: number; notas: string | null }>;
  total?: number;
};
type Cola = { pendiente: Entrada[]; aceptado: Entrada[]; en_preparacion: Entrada[]; listo: Entrada[]; revision: Entrada[] };

const qref = <A extends Record<string, unknown>, R>(name: string) => makeFunctionReference<"query", A, R>(name);
const mref = <A extends Record<string, unknown>, R>(name: string) => makeFunctionReference<"mutation", A, R>(name);
const panel = {
  cola: qref<Record<string, never>, Cola>("takeawayPanel:cola"),
  aceptar: mref<{ orderId: Id<"orders"> }, null>("takeawayPanel:aceptar"),
  rechazar: mref<{ orderId: Id<"orders">; motivo: string }, null>("takeawayPanel:rechazar"),
  entregarYCobrar: mref<{ orderId: Id<"orders">; medio?: "efectivo" | "transferencia" }, null>("takeawayPanel:entregarYCobrar"),
  marcarRevision: mref<Record<string, never>, null>("takeawayPanel:marcarRevision"),
};
const takeaway = {
  confirmar: mref<Record<string, unknown>, { token: string }>("takeaway:confirmar"),
  seguimiento: qref<{ token: string }, { estado: string; motivoCancelacion: string | null } | null>("takeaway:seguimiento"),
  guardarConfiguracion: mref<Record<string, unknown>, null>("takeaway:guardarConfiguracion"),
};

/** Wall-clock time in Buenos Aires (UTC-3). 2026-11-19 is a Thursday (dia 4). */
const ar = (fechaHora: string) => Date.parse(`${fechaHora}:00-03:00`);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(ar("2026-11-19T21:02"));
});
afterEach(() => vi.useRealTimers());

async function abierto() {
  const f = await setup();
  const c = await cartaDePrueba(f);
  await f.as("dueno").mutation(takeaway.guardarConfiguracion, {
    horario: [{ dia: 4, desde: "20:00", hasta: "00:30" }],
    preparacionMinutos: 20,
    anticipacionMinutos: 20,
  });
  let n = 0;
  const pedir = async (nombre = "Ana Pérez") => {
    n += 1;
    const { token } = await f.t.mutation(takeaway.confirmar, {
      items: [
        { productId: c.milanesa, opciones: [c.jugosa, c.queso], cantidad: 2, notas: "sin sal" },
        { productId: c.flan, opciones: [], cantidad: 1 },
      ],
      nombre,
      telefono: `11 1234-56${String(n).padStart(2, "0")}`,
      retiro: { tipo: "lo_antes_posible" },
    });
    const order = (await ordersOf(f)).orders.find((o) => o.takeAway?.token === token)!;
    return { token, id: order._id as Id<"orders"> };
  };
  /** Moves the order to a state (the earlier steps are covered by orders:* tests). */
  const en = (id: Id<"orders">, estado: Doc<"orders">["estado"]) => f.t.run((ctx) => ctx.db.patch(id, { estado }));
  return { f, c, pedir, en };
}

const colaDe = (f: Fixture, quien: UserKey = "encargado") => f.as(quien).query(panel.cola, {});
const tomar = async (f: Fixture, id: Id<"orders">) => (await getOrder(f, id))!;

describe("S8: cola por estado", () => {
  it("groups open take away orders by state, oldest first, with what the staff needs", async () => {
    const { f, pedir, en } = await abierto();
    const a = await pedir("Ana Pérez");
    const b = await pedir("Beto Gómez");
    const c = await pedir("Carla Ruiz");
    const d = await pedir("Dani Soto");
    const e = await pedir("Eva Luna");
    await en(c.id, "aceptado");
    await en(d.id, "listo");
    await en(e.id, "cancelado");
    const cola = await colaDe(f);
    expect(cola.pendiente.map((o) => o._id)).toEqual([a.id, b.id]);
    expect(cola.aceptado.map((o) => o._id)).toEqual([c.id]);
    expect(cola.en_preparacion).toEqual([]);
    expect(cola.listo.map((o) => o._id)).toEqual([d.id]);
    expect(cola.revision).toEqual([]);
    const o = cola.pendiente[0]!;
    expect(o).toMatchObject({
      estado: "pendiente",
      nombre: "Ana Pérez",
      telefono: "+541112345601",
      loAntesPosible: true,
      revision: false,
      total: 2 * 900000 + 300000,
    });
    expect(o.retiroEn).toBeGreaterThan(o.creadoEn);
    expect(o.items).toEqual([
      { nombre: "Milanesa", variantes: ["Punto: Jugosa", "Extras: Queso"], cantidad: 2, notas: "sin sal" },
      { nombre: "Flan", variantes: [], cantidad: 1, notas: null },
    ]);
  });

  it("leaves out mesa orders and delivered orders", async () => {
    const { f, c, pedir, en } = await abierto();
    const t = await pedir();
    await f.as("dueno").mutation(pedidos.crear, { canal: "mesa", items: [{ productId: c.agua, opciones: [], cantidad: 1 }] });
    expect((await colaDe(f)).pendiente.map((o) => o._id)).toEqual([t.id]);
    await en(t.id, "entregado");
    expect((await colaDe(f)).pendiente).toEqual([]);
  });

  it("flags orders for review in their own list too, and drops them once closed", async () => {
    const { f, pedir, en } = await abierto();
    const a = await pedir();
    await pedir();
    await f.t.run(async (ctx) => {
      const o = (await ctx.db.get(a.id))!;
      await ctx.db.patch(a.id, { takeAway: { ...o.takeAway!, revision: true } });
    });
    const cola = await colaDe(f);
    expect(cola.revision.map((o) => o._id)).toEqual([a.id]);
    expect(cola.revision[0]!.revision).toBe(true);
    expect(cola.pendiente.map((o) => o.revision)).toEqual([true, false]);
    await en(a.id, "cancelado");
    expect((await colaDe(f)).revision).toEqual([]);
  });

  it("shows the total to who sells or cancels, never to the kitchen", async () => {
    const { f, pedir } = await abierto();
    await pedir();
    for (const quien of ["dueno", "encargado", "mozo"] as const) {
      expect((await colaDe(f, quien)).pendiente[0]!.total, quien).toBe(2100000);
    }
    const sin = (await colaDe(f, "cocina")).pendiente[0]!;
    expect("total" in sin).toBe(false);
    expect(sin.items).toHaveLength(2);
  });

  it("requires orders.read and a member", async () => {
    const { f } = await abierto();
    await expect(f.as("sinMembresia").query(panel.cola, {})).rejects.toBeDefined();
    await expect(f.as("desactivado").query(panel.cola, {})).rejects.toBeDefined();
    await expect(f.t.query(panel.cola, {})).rejects.toBeDefined();
  });
});

describe("S7 S8 S10: aceptar", () => {
  it("moves pendiente to aceptado and the customer sees it at once", async () => {
    const { f, pedir } = await abierto();
    const { token, id } = await pedir();
    await f.as("encargado").mutation(panel.aceptar, { orderId: id });
    expect((await tomar(f, id)).estado).toBe("aceptado");
    expect((await f.t.query(takeaway.seguimiento, { token }))!.estado).toBe("aceptado");
  });

  it("rejects every state but pendiente, leaving data unchanged", async () => {
    const { f, pedir, en } = await abierto();
    const { id } = await pedir();
    for (const estado of ["aceptado", "en_preparacion", "listo", "entregado", "cancelado"] as const) {
      await en(id, estado);
      await expectRejectedUnchanged(f, () => f.as("encargado").mutation(panel.aceptar, { orderId: id }), "INVALID_TRANSITION");
    }
  });

  it("rejects a mesa order", async () => {
    const { f, c } = await abierto();
    const { id } = await f.as("dueno").mutation(pedidos.crear, { canal: "mesa", items: [{ productId: c.agua, opciones: [], cantidad: 1 }] });
    await expectRejectedUnchanged(f, () => f.as("encargado").mutation(panel.aceptar, { orderId: id }), "INVALID_TRANSITION");
  });

  it("is denied to mozo (no orders.cancel) and cocina", async () => {
    const { f, pedir } = await abierto();
    const { id } = await pedir();
    for (const quien of ["mozo", "cocina"] as const) {
      await expectRejectedUnchanged(f, () => f.as(quien).mutation(panel.aceptar, { orderId: id }), "FORBIDDEN", MSG.noPermission);
    }
  });
});

describe("S7 S10: rechazar", () => {
  it("from pendiente: cancels with the motivo, voids the items, audits like orders:cancelar", async () => {
    const { f, pedir } = await abierto();
    const { token, id } = await pedir();
    await f.as("encargado").mutation(panel.rechazar, { orderId: id, motivo: "  Sin stock de milanesa  " });
    const order = await tomar(f, id);
    expect(order.estado).toBe("cancelado");
    expect(order.motivoCancelacion).toBe("Sin stock de milanesa");
    const items = await itemsOf(f, id);
    expect(items.every((i) => i.anulado && i.motivoAnulacion === "Sin stock de milanesa")).toBe(true);
    const rows = (await auditRows(f)).filter((r) => r.accion === "orders.cancel");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      accion: "orders.cancel",
      entidad: "orders",
      motivo: "Sin stock de milanesa",
      antes: { estado: "pendiente" },
      despues: { estado: "cancelado" },
    });
    const s = await f.t.query(takeaway.seguimiento, { token });
    expect(s).toMatchObject({ estado: "cancelado", motivoCancelacion: "Sin stock de milanesa" });
    expect((await colaDe(f)).pendiente).toEqual([]);
  });

  it("requires a motivo: blank or over 500 characters is rejected, unchanged", async () => {
    const { f, pedir } = await abierto();
    const { id } = await pedir();
    await expectRejectedUnchanged(f, () => f.as("encargado").mutation(panel.rechazar, { orderId: id, motivo: "   " }), "INVALID_INPUT", "Indicá el motivo.");
    await expectRejectedUnchanged(f, () => f.as("encargado").mutation(panel.rechazar, { orderId: id, motivo: "x".repeat(501) }), "INVALID_INPUT");
    await f.as("encargado").mutation(panel.rechazar, { orderId: id, motivo: "x".repeat(500) });
    expect((await tomar(f, id)).estado).toBe("cancelado");
  });

  it("after accepting it is rejected, unless the order is flagged for review (R5)", async () => {
    const { f, pedir, en } = await abierto();
    const { id } = await pedir();
    for (const estado of ["aceptado", "en_preparacion", "listo"] as const) {
      await en(id, estado);
      await expectRejectedUnchanged(f, () => f.as("encargado").mutation(panel.rechazar, { orderId: id, motivo: "No vino" }), "INVALID_TRANSITION");
    }
    await f.t.run(async (ctx) => {
      const o = (await ctx.db.get(id))!;
      await ctx.db.patch(id, { takeAway: { ...o.takeAway!, revision: true } });
    });
    await f.as("encargado").mutation(panel.rechazar, { orderId: id, motivo: "No vino" });
    expect((await tomar(f, id)).estado).toBe("cancelado");
    expect((await itemsOf(f, id)).every((i) => i.anulado)).toBe(true);
    expect((await auditRows(f)).filter((r) => r.accion === "orders.cancel")[0]).toMatchObject({ accion: "orders.cancel", antes: { estado: "listo" }, motivo: "No vino" });
  });

  it("never reopens a delivered or cancelled order, even flagged", async () => {
    const { f, pedir, en } = await abierto();
    const { id } = await pedir();
    await f.t.run(async (ctx) => {
      const o = (await ctx.db.get(id))!;
      await ctx.db.patch(id, { takeAway: { ...o.takeAway!, revision: true } });
    });
    for (const estado of ["entregado", "cancelado"] as const) {
      await en(id, estado);
      await expectRejectedUnchanged(f, () => f.as("encargado").mutation(panel.rechazar, { orderId: id, motivo: "x" }), "INVALID_TRANSITION");
    }
  });

  it("rejects a mesa order and a missing order; denied to mozo and cocina", async () => {
    const { f, c, pedir } = await abierto();
    const mesa = await f.as("dueno").mutation(pedidos.crear, { canal: "mesa", items: [{ productId: c.agua, opciones: [], cantidad: 1 }] });
    await expectRejectedUnchanged(f, () => f.as("encargado").mutation(panel.rechazar, { orderId: mesa.id, motivo: "x" }), "INVALID_TRANSITION");
    const { id } = await pedir();
    await f.t.run((ctx) => ctx.db.delete(id));
    await expectRejectedUnchanged(f, () => f.as("encargado").mutation(panel.rechazar, { orderId: id, motivo: "x" }), "NOT_FOUND");
    const otro = await pedir();
    for (const quien of ["mozo", "cocina"] as const) {
      await expectRejectedUnchanged(f, () => f.as(quien).mutation(panel.rechazar, { orderId: otro.id, motivo: "x" }), "FORBIDDEN", MSG.noPermission);
    }
  });
});

const pagosDe = (f: Fixture, orderId: Id<"orders">) =>
  f.t.run((ctx) => ctx.db.query("payments").withIndex("by_order", (q) => q.eq("orderId", orderId)).collect());
const todosLosPagos = (f: Fixture) => f.t.run((ctx) => ctx.db.query("payments").collect());
/** `expectRejectedUnchanged` does not snapshot `payments`: this proves no payment row changed either. */
async function rechazadoSinPagos(f: Fixture, call: () => Promise<unknown>, code: string, message?: string) {
  const antes = await todosLosPagos(f);
  await expectRejectedUnchanged(f, call, code, message);
  expect(await todosLosPagos(f)).toEqual(antes);
}

describe("S8 S10: entregarYCobrar", () => {
  it("moves listo to entregado and records one approved manual payment: medio, who loaded it, server amount (S6)", async () => {
    const { f, pedir, en } = await abierto();
    const { id } = await pedir();
    await en(id, "listo");
    vi.setSystemTime(ar("2026-11-19T21:40"));
    await f.as("encargado").mutation(panel.entregarYCobrar, { orderId: id, medio: "efectivo" });
    const order = await tomar(f, id);
    expect(order.estado).toBe("entregado");
    expect(order.takeAway?.cobradoEn).toBeUndefined();
    expect(order.takeAway?.cobradoPor).toBeUndefined();
    expect(order.takeAway?.token).toBeDefined();
    expect((await colaDe(f)).listo).toEqual([]);
    const pagos = await pagosDe(f, id);
    expect(pagos).toHaveLength(1);
    expect(pagos[0]).toMatchObject({
      medio: "efectivo",
      estado: "approved",
      monto: 2 * 900000 + 300000,
      moneda: "ARS",
      registradoPor: f.users.encargado,
      creadoEn: ar("2026-11-19T21:40"),
    });
    expect(pagos[0]!.idempotencyKey).toMatch(/^manual:[0-9a-f]{32}$/);
    expect(pagos[0]!.externalReference).toBeUndefined();
    expect(pagos[0]!.mpPaymentId).toBeUndefined();
    const rows = (await auditRows(f)).filter((r) => r.accion === "payments.register");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ entidad: "payments", entidadId: pagos[0]!._id });
    expect(rows[0]!.despues).toEqual({ orderId: id, medio: "efectivo", monto: 2100000, estado: "approved" });
  });

  it("transferencia is recorded as such; the amount skips voided items", async () => {
    const { f, pedir, en } = await abierto();
    const { id } = await pedir();
    const [mila] = await itemsOf(f, id);
    await f.t.run((ctx) => ctx.db.patch(mila!._id, { anulado: true, motivoAnulacion: "x" }));
    await en(id, "listo");
    await f.as("dueno").mutation(panel.entregarYCobrar, { orderId: id, medio: "transferencia" });
    expect(await pagosDe(f, id)).toMatchObject([{ medio: "transferencia", monto: 300000, registradoPor: f.users.dueno }]);
  });

  it("needs a medio when the order was not paid online; an invalid medio is rejected; nothing changes", async () => {
    const { f, pedir, en } = await abierto();
    const { id } = await pedir();
    await en(id, "listo");
    await rechazadoSinPagos(f, () => f.as("encargado").mutation(panel.entregarYCobrar, { orderId: id }), "INVALID_INPUT", "Elegí cómo se cobró: efectivo o transferencia.");
    await expect(
      f.as("encargado").mutation(panel.entregarYCobrar, { orderId: id, medio: "mercadopago" } as never),
    ).rejects.toBeDefined();
    expect(await todosLosPagos(f)).toEqual([]);
    expect((await tomar(f, id)).estado).toBe("listo");
  });

  it("a second cobro never duplicates the payment: an order that already has an approved payment is CONFLICT", async () => {
    const { f, pedir, en } = await abierto();
    const { id } = await pedir();
    await en(id, "listo");
    const ahora = Date.now();
    await f.t.run((ctx) =>
      ctx.db.insert("payments", {
        orderId: id,
        monto: 2100000,
        moneda: "ARS",
        medio: "efectivo",
        estado: "approved",
        idempotencyKey: "manual:previo",
        creadoEn: ahora,
        actualizadoEn: ahora,
      }),
    );
    await rechazadoSinPagos(f, () => f.as("encargado").mutation(panel.entregarYCobrar, { orderId: id, medio: "transferencia" }), "CONFLICT", "Este pedido ya está cobrado.");
    expect(await pagosDe(f, id)).toHaveLength(1);
    // the same after the real flow: delivered orders cannot be collected again
    const otro = await abierto();
    const b = await otro.pedir();
    await otro.en(b.id, "listo");
    await otro.f.as("encargado").mutation(panel.entregarYCobrar, { orderId: b.id, medio: "efectivo" });
    await rechazadoSinPagos(otro.f, () => otro.f.as("encargado").mutation(panel.entregarYCobrar, { orderId: b.id, medio: "efectivo" }), "INVALID_TRANSITION");
    expect(await pagosDe(otro.f, b.id)).toHaveLength(1);
  });

  it("a legacy order that only has cobradoEn still reads as cobrado: no second payment", async () => {
    const { f, pedir, en } = await abierto();
    const { id } = await pedir();
    await en(id, "listo");
    const order = await tomar(f, id);
    await f.t.run((ctx) => ctx.db.patch(id, { takeAway: { ...order.takeAway!, cobradoEn: ar("2026-11-19T21:30"), cobradoPor: f.users.encargado } }));
    await rechazadoSinPagos(f, () => f.as("encargado").mutation(panel.entregarYCobrar, { orderId: id, medio: "efectivo" }), "CONFLICT", "Este pedido ya está cobrado.");
  });

  it("an order paid online is delivered without a manual payment; sending a medio is rejected", async () => {
    const { f, pedir, en } = await abierto();
    const { id } = await pedir();
    await en(id, "listo");
    const order = await tomar(f, id);
    await f.t.run((ctx) => ctx.db.patch(id, { takeAway: { ...order.takeAway!, pago: "online", pagoAprobadoEn: ar("2026-11-19T21:05") } }));
    await rechazadoSinPagos(
      f,
      () => f.as("encargado").mutation(panel.entregarYCobrar, { orderId: id, medio: "efectivo" }),
      "INVALID_INPUT",
      "Este pedido ya está pagado online: no se registra otro cobro.",
    );
    await f.as("encargado").mutation(panel.entregarYCobrar, { orderId: id });
    expect((await tomar(f, id)).estado).toBe("entregado");
    expect(await todosLosPagos(f)).toEqual([]);
    expect((await auditRows(f)).filter((r) => r.accion === "payments.register")).toEqual([]);
  });

  it("a medio needs payments.register on top of orders.cancel; delivering a paid-online order does not", async () => {
    const { f, pedir, en } = await abierto();
    const { id } = await pedir();
    await en(id, "listo");
    await f.t.run(async (ctx) => {
      const rol = await ctx.db.query("roles").withIndex("by_clave", (q) => q.eq("clave", "encargado")).unique();
      await ctx.db.patch(rol!._id, { permisos: rol!.permisos.filter((p) => p !== "payments.register") });
    });
    await rechazadoSinPagos(f, () => f.as("encargado").mutation(panel.entregarYCobrar, { orderId: id, medio: "efectivo" }), "FORBIDDEN", MSG.noPermission);
    const order = await tomar(f, id);
    await f.t.run((ctx) => ctx.db.patch(id, { takeAway: { ...order.takeAway!, pago: "online", pagoAprobadoEn: ar("2026-11-19T21:05") } }));
    await f.as("encargado").mutation(panel.entregarYCobrar, { orderId: id });
    expect((await tomar(f, id)).estado).toBe("entregado");
  });

  it("rejects every state but listo, leaving data unchanged", async () => {
    const { f, pedir, en } = await abierto();
    const { id } = await pedir();
    for (const estado of ["pendiente", "aceptado", "en_preparacion", "entregado", "cancelado"] as const) {
      await en(id, estado);
      await expectRejectedUnchanged(f, () => f.as("encargado").mutation(panel.entregarYCobrar, { orderId: id, medio: "efectivo" }), "INVALID_TRANSITION");
    }
  });

  it("rejects a mesa order; denied to mozo and cocina", async () => {
    const { f, c, pedir, en } = await abierto();
    const mesa = await f.as("dueno").mutation(pedidos.crear, { canal: "mesa", items: [{ productId: c.agua, opciones: [], cantidad: 1 }] });
    await en(mesa.id, "listo");
    await expectRejectedUnchanged(f, () => f.as("encargado").mutation(panel.entregarYCobrar, { orderId: mesa.id, medio: "efectivo" }), "INVALID_TRANSITION");
    const { id } = await pedir();
    await en(id, "listo");
    for (const quien of ["mozo", "cocina"] as const) {
      await expectRejectedUnchanged(f, () => f.as(quien).mutation(panel.entregarYCobrar, { orderId: id, medio: "efectivo" }), "FORBIDDEN", MSG.noPermission);
    }
  });
});

describe("S11 R5: pedido no retirado al cierre del día queda marcado para revisión", () => {
  /** An open order whose pickup was `retiro`, with the clock at `ahora` (cierre del día 04:00). */
  async function conRetiro(retiro: string, ahora: string, estado: Doc<"orders">["estado"] = "listo") {
    vi.setSystemTime(ar("2026-11-19T21:02"));
    const x = await abierto();
    const { id } = await x.pedir();
    await x.f.t.run(async (ctx) => {
      const o = (await ctx.db.get(id))!;
      await ctx.db.patch(id, { estado, takeAway: { ...o.takeAway!, retiroEn: ar(retiro) } });
    });
    vi.setSystemTime(ar(ahora));
    return { ...x, id };
  }
  const correr = (f: Fixture) => f.t.mutation(panel.marcarRevision, {});
  const marcado = async (f: Fixture, id: Id<"orders">) => (await tomar(f, id)).takeAway?.revision === true;

  it("flags an open order once the bar day of its pickup has ended", async () => {
    const { f, id } = await conRetiro("2026-11-19T22:00", "2026-11-20T04:15");
    await correr(f);
    expect(await marcado(f, id)).toBe(true);
    expect((await colaDe(f)).revision.map((o) => o._id)).toEqual([id]);
  });

  it("flags every open state", async () => {
    for (const estado of ["pendiente", "aceptado", "en_preparacion", "listo"] as const) {
      const { f, id } = await conRetiro("2026-11-19T22:00", "2026-11-20T05:00", estado);
      await correr(f);
      expect(await marcado(f, id), estado).toBe(true);
    }
  });

  it("does not flag before the cierre (03:59) and flags from the cierre (04:00)", async () => {
    const antes = await conRetiro("2026-11-19T22:00", "2026-11-20T03:59");
    await correr(antes.f);
    expect(await marcado(antes.f, antes.id)).toBe(false);
    const justo = await conRetiro("2026-11-19T22:00", "2026-11-20T04:00");
    await correr(justo.f);
    expect(await marcado(justo.f, justo.id)).toBe(true);
  });

  it("does not flag a pickup after the last cierre, nor one in the same bar day", async () => {
    // Pickup 04:00 is already the next bar day: not flagged until the following cierre.
    const a = await conRetiro("2026-11-20T04:00", "2026-11-20T10:00");
    await correr(a.f);
    expect(await marcado(a.f, a.id)).toBe(false);
    const b = await conRetiro("2026-11-19T23:30", "2026-11-19T23:45");
    await correr(b.f);
    expect(await marcado(b.f, b.id)).toBe(false);
  });

  it("flags a pickup of a previous day, even days late", async () => {
    const { f, id } = await conRetiro("2026-11-17T20:00", "2026-11-19T21:30", "pendiente");
    await correr(f);
    expect(await marcado(f, id)).toBe(true);
  });

  it("ignores delivered, cancelled and mesa orders", async () => {
    for (const estado of ["entregado", "cancelado"] as const) {
      const { f, id } = await conRetiro("2026-11-19T22:00", "2026-11-20T05:00", estado);
      await correr(f);
      expect(await marcado(f, id), estado).toBe(false);
    }
    vi.setSystemTime(ar("2026-11-19T21:02"));
    const { f, c } = await abierto();
    const mesa = await f.as("dueno").mutation(pedidos.crear, { canal: "mesa", items: [{ productId: c.agua, opciones: [], cantidad: 1 }] });
    vi.setSystemTime(ar("2026-11-25T12:00"));
    await correr(f);
    expect((await getOrder(f, mesa.id))!.takeAway).toBeUndefined();
  });

  it("is idempotent: a second run changes nothing", async () => {
    const { f, id } = await conRetiro("2026-11-19T22:00", "2026-11-20T05:00");
    await correr(f);
    const despues = await f.snapshot();
    await correr(f);
    expect(await f.snapshot()).toEqual(despues);
    expect(await marcado(f, id)).toBe(true);
  });

  it("uses the configured cierre del día and zone", async () => {
    const { f, id } = await conRetiro("2026-11-19T22:00", "2026-11-20T04:15");
    await f.t.run(async (ctx) => {
      const row = (await ctx.db.query("configuracion").first())!;
      await ctx.db.patch(row._id, { cierreDia: "06:00" });
    });
    await correr(f);
    expect(await marcado(f, id)).toBe(false);
    vi.setSystemTime(ar("2026-11-20T06:00"));
    await correr(f);
    expect(await marcado(f, id)).toBe(true);
  });
});

describe("crons", () => {
  it("runs the review marker every 15 minutes", async () => {
    const crons = (await import("./crons")).default as unknown as { crons: Record<string, { schedule: unknown; name: string }> };
    // Other features add their own crons (pagos-mercadopago T7); this one must stay as is.
    const jobs = Object.values(crons.crons).filter((j) => j.name === "takeawayPanel:marcarRevision");
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ schedule: { type: "interval", minutes: 15 } });
  });
});
