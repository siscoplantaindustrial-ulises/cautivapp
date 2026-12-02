// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Doc, Id } from "./_generated/dataModel";
import { setup, type Fixture } from "./_test/access.fixture";
import { cartaDePrueba, pedidos } from "./_test/orders.helper";

type Contadores = Record<string, number>;
const contadores = makeFunctionReference<"query", Record<string, never>, Contadores>("panel:contadores");

const ar = (fechaHora: string) => Date.parse(`${fechaHora}:00-03:00`);
const HOY = "2026-11-19";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(ar(`${HOY}T09:00`));
});
afterEach(() => vi.useRealTimers());

type Estado = Doc<"orders">["estado"];
type Pago = "al_retirar" | "online";

/** Inserts orders straight in the table: the flows that create them have their own tests. */
function mundo(f: Fixture) {
  let n = 0;
  const takeaway = (estado: Estado, x: { pago?: Pago; aprobado?: boolean; revision?: boolean } = {}) =>
    f.t.run((ctx) => {
      n += 1;
      return ctx.db.insert("orders", {
        canal: "takeaway",
        estado,
        takeAway: {
          token: `ta${n}`,
          nombre: "Ana",
          telefono: "+541112345678",
          retiroEn: 1,
          loAntesPosible: true,
          pago: x.pago ?? "al_retirar",
          ...(x.aprobado ? { pagoAprobadoEn: 1 } : {}),
          ...(x.revision ? { revision: true } : {}),
        },
      });
    });
  const vianda = (estado: Estado, x: { fecha?: string; pago?: Pago; aprobado?: boolean } = {}) =>
    f.t.run(async (ctx) => {
      n += 1;
      const customerId = await ctx.db.insert("customers", { nombre: "Ana", consentimiento: { version: "v1", fecha: 1 }, actualizadoEn: 1 });
      const menuId = await ctx.db.insert("viandaMenus", { fecha: x.fecha ?? HOY });
      const platoId = await ctx.db.insert("viandaPlatos", { menuId, nombre: "Milanesa", precio: 5000, cupo: 8, reservados: 0, guarniciones: [], orden: 0 });
      return ctx.db.insert("orders", {
        canal: "vianda",
        estado,
        vianda: {
          token: `v${n}`,
          customerId,
          nombre: "Ana",
          telefono: "+541112345678",
          fecha: x.fecha ?? HOY,
          franja: { desde: "12:00", hasta: "14:00" },
          platoId,
          plato: "Milanesa",
          cantidad: 1,
          precioUnitario: 5000,
          pago: x.pago ?? "al_retirar",
          ...(x.aprobado ? { pagoAprobadoEn: 1 } : {}),
        },
      });
    });
  const pago = (orderId: Id<"orders">, revision: boolean) =>
    f.t.run((ctx) =>
      ctx.db.insert("payments", {
        orderId,
        monto: 1000,
        moneda: "ARS",
        medio: "efectivo",
        estado: "approved",
        idempotencyKey: `k${++n}`,
        creadoEn: 1,
        actualizadoEn: 1,
        ...(revision ? { revision: { motivo: "Monto distinto", en: 1 } } : {}),
      }),
    );
  const estado = (id: Id<"orders">, e: Estado) => f.t.run((ctx) => ctx.db.patch(id, { estado: e }));
  return { takeaway, vianda, pago, estado };
}

const reserva = (f: Fixture, estado: Doc<"reservations">["estado"], x: { fecha?: string; hora?: string } = {}) =>
  f.t.run((ctx) =>
    ctx.db.insert("reservations", {
      fecha: x.fecha ?? HOY,
      hora: x.hora ?? "21:00",
      inicioMs: ar(`${x.fecha ?? HOY}T${x.hora ?? "21:00"}`),
      personas: 4,
      nombre: "Ana",
      telefono: "+541155551234",
      estado,
      token: `t${Math.random()}`,
      origen: "publico",
    }),
  );

const ver = (f: Fixture, quien: "dueno" | "encargado" | "mozo" | "cocina" = "encargado") => f.as(quien).query(contadores, {});

describe("panel:contadores", () => {
  it("is zero everywhere when nothing is waiting", async () => {
    const f = await setup();
    expect(await ver(f)).toEqual({ "/panel/pedidos": 0, "/panel/viandas": 0, "/panel/pagos": 0, "/panel/reservas": 0 });
  });

  it("take away: pending orders plus the ones under review, each once", async () => {
    const f = await setup();
    const w = mundo(f);
    await w.takeaway("pendiente");
    await w.takeaway("pendiente", { revision: true });
    await w.takeaway("aceptado", { revision: true });
    await w.takeaway("listo", { revision: true });
    await w.takeaway("aceptado");
    await w.takeaway("en_preparacion");
    await w.takeaway("listo");
    expect((await ver(f))["/panel/pedidos"]).toBe(4);
  });

  it("take away: accepting a pending order or closing a reviewed one drops the count", async () => {
    const f = await setup();
    const w = mundo(f);
    const a = await w.takeaway("pendiente");
    const b = await w.takeaway("aceptado", { revision: true });
    expect((await ver(f))["/panel/pedidos"]).toBe(2);
    await w.estado(a, "aceptado");
    expect((await ver(f))["/panel/pedidos"]).toBe(1);
    await w.estado(b, "entregado");
    expect((await ver(f))["/panel/pedidos"]).toBe(0);
    const c = await w.takeaway("pendiente");
    await w.estado(c, "cancelado");
    expect((await ver(f))["/panel/pedidos"]).toBe(0);
  });

  it("take away: online orders waiting for payment, mesa orders and viandas do not count", async () => {
    const f = await setup();
    const w = mundo(f);
    await w.takeaway("pendiente", { pago: "online" });
    await w.takeaway("pendiente", { pago: "online", revision: true });
    await w.vianda("pendiente");
    const carta = await cartaDePrueba(f);
    await f.as("dueno").mutation(pedidos.crear, { canal: "mesa", items: [{ productId: carta.agua, opciones: [], cantidad: 1 }] });
    expect((await ver(f))["/panel/pedidos"]).toBe(0);
    await w.takeaway("pendiente", { pago: "online", aprobado: true });
    expect((await ver(f))["/panel/pedidos"]).toBe(1);
  });

  it("viandas: today's orders not delivered nor cancelled, whatever the open state", async () => {
    const f = await setup();
    const w = mundo(f);
    await w.vianda("pendiente");
    await w.vianda("aceptado");
    await w.vianda("listo");
    await w.vianda("entregado");
    await w.vianda("cancelado");
    expect((await ver(f))["/panel/viandas"]).toBe(3);
  });

  it("viandas: delivering or cancelling drops the count", async () => {
    const f = await setup();
    const w = mundo(f);
    const a = await w.vianda("pendiente");
    const b = await w.vianda("listo");
    await w.estado(a, "entregado");
    expect((await ver(f))["/panel/viandas"]).toBe(1);
    await w.estado(b, "cancelado");
    expect((await ver(f))["/panel/viandas"]).toBe(0);
  });

  it("viandas: other days, take away and online orders waiting for payment do not count", async () => {
    const f = await setup();
    const w = mundo(f);
    await w.vianda("pendiente", { fecha: "2026-11-18" });
    await w.vianda("pendiente", { fecha: "2026-11-20" });
    await w.vianda("pendiente", { pago: "online" });
    await w.takeaway("pendiente");
    expect((await ver(f))["/panel/viandas"]).toBe(0);
    await w.vianda("pendiente", { pago: "online", aprobado: true });
    expect((await ver(f))["/panel/viandas"]).toBe(1);
  });

  it("viandas: today is the bar's calendar day, not the UTC one", async () => {
    const f = await setup();
    const w = mundo(f);
    vi.setSystemTime(ar(`${HOY}T22:30`)); // already the 20th in UTC
    await w.vianda("pendiente");
    await w.vianda("pendiente", { fecha: "2026-11-20" });
    expect((await ver(f))["/panel/viandas"]).toBe(1);
  });

  it("pagos: payments flagged for review; clearing the flag drops the count", async () => {
    const f = await setup();
    const w = mundo(f);
    const o = await w.takeaway("aceptado");
    const p1 = await w.pago(o, true);
    await w.pago(o, true);
    await w.pago(o, false);
    expect((await ver(f))["/panel/pagos"]).toBe(2);
    await f.t.run((ctx) => ctx.db.patch(p1, { revision: undefined }));
    expect((await ver(f))["/panel/pagos"]).toBe(1);
  });

  it("returns only the tabs of the member's permissions", async () => {
    const f = await setup();
    const w = mundo(f);
    await w.takeaway("pendiente");
    await w.vianda("pendiente");
    await w.pago(await w.takeaway("aceptado"), true);
    expect(await ver(f, "dueno")).toEqual({ "/panel/pedidos": 1, "/panel/viandas": 1, "/panel/pagos": 1, "/panel/reservas": 0 });
    expect(await ver(f, "encargado")).toEqual({ "/panel/pedidos": 1, "/panel/viandas": 1, "/panel/pagos": 1, "/panel/reservas": 0 });
    // mozo and cocina read orders but cannot refund: no Pagos key at all.
    expect(await ver(f, "mozo")).toEqual({ "/panel/pedidos": 1, "/panel/viandas": 1 });
    expect(await ver(f, "cocina")).toEqual({ "/panel/pedidos": 1, "/panel/viandas": 1 });
  });

  it("returns no key to a member without any of the permissions", async () => {
    const f = await setup();
    await f.t.run(async (ctx) => {
      const role = await ctx.db.query("roles").withIndex("by_clave", (q) => q.eq("clave", "cocina")).unique();
      await ctx.db.patch(role!._id, { permisos: ["products.read"] });
    });
    expect(await ver(f, "cocina")).toEqual({});
  });

  it("reservas: today's confirmed reservations not yet arrived", async () => {
    const f = await setup();
    await reserva(f, "confirmada");
    await reserva(f, "confirmada", { hora: "23:00" });
    await reserva(f, "confirmada", { fecha: "2026-11-20" });
    await reserva(f, "confirmada", { fecha: "2026-11-18" });
    for (const e of ["pendiente", "cancelada", "finalizada", "no_presentada", "rechazada"] as const) await reserva(f, e);
    expect((await ver(f))["/panel/reservas"]).toBe(2);
    expect((await ver(f, "dueno"))["/panel/reservas"]).toBe(2);
  });

  it("reservas: arriving or cancelling drops the count; the day is the bar's, not UTC", async () => {
    const f = await setup();
    const a = await reserva(f, "confirmada");
    const b = await reserva(f, "confirmada");
    await f.t.run((ctx) => ctx.db.patch(a, { estado: "finalizada" }));
    expect((await ver(f))["/panel/reservas"]).toBe(1);
    await f.t.run((ctx) => ctx.db.patch(b, { estado: "cancelada" }));
    expect((await ver(f))["/panel/reservas"]).toBe(0);
    // 23:30 in Buenos Aires is already the next day in UTC: still the bar's today.
    vi.setSystemTime(ar(`${HOY}T23:30`));
    await reserva(f, "confirmada", { hora: "23:45" });
    expect((await ver(f))["/panel/reservas"]).toBe(1);
  });

  it("reservas: no key without reservations.manage", async () => {
    const f = await setup();
    await reserva(f, "confirmada");
    expect("/panel/reservas" in (await ver(f, "mozo"))).toBe(false);
    expect("/panel/reservas" in (await ver(f, "cocina"))).toBe(false);
  });

  it("rejects a user without an active membership", async () => {
    const f = await setup();
    await expect(f.as("desactivado").query(contadores, {})).rejects.toThrow();
    await expect(f.as("sinMembresia").query(contadores, {})).rejects.toThrow();
  });
});
