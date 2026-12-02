// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "./_generated/dataModel";
import { PRIVACY_POLICY_VERSION } from "./_lib/privacy";
import { MENSAJES_VIANDAS } from "./_lib/viandas";
import { MSG, type Fixture, expectRejectedUnchanged, setup } from "./_test/access.fixture";

const menu = {
  guardarConfiguracion: makeFunctionReference<"mutation">("viandasMenu:guardarConfiguracion"),
  agregarPlato: makeFunctionReference<"mutation">("viandasMenu:agregarPlato"),
};
const viandas = {
  pedir: makeFunctionReference<"mutation">("viandas:pedir"),
  cancelarCliente: makeFunctionReference<"mutation">("viandas:cancelar"),
};
const panel = {
  lista: makeFunctionReference<"query">("viandasPanel:lista"),
  marcarListo: makeFunctionReference<"mutation">("viandasPanel:marcarListo"),
  entregarYCobrar: makeFunctionReference<"mutation">("viandasPanel:entregarYCobrar"),
  cancelar: makeFunctionReference<"mutation">("viandasPanel:cancelar"),
};
const ensureUser = makeFunctionReference<"mutation">("users:ensureUser");
const register = makeFunctionReference<"mutation">("customers:register");

const ar = (fechaHora: string) => Date.parse(`${fechaHora}:00-03:00`);
const HOY = "2026-11-19";
const retiro = { desde: "12:00", hasta: "14:00" };
const milanesa = { nombre: "Milanesa", precio: 850000, cupo: 8, guarniciones: ["Puré", "Ensalada"] };
const tarta = { nombre: "Tarta de verdura", precio: 700000, cupo: 5, guarniciones: [] };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(ar(`${HOY}T09:00`));
});
afterEach(() => vi.useRealTimers());

async function dia(f: Fixture, platos = [milanesa]) {
  const ids: Id<"viandaPlatos">[] = [];
  for (const p of platos) ids.push(await f.as("dueno").mutation(menu.agregarPlato, { fecha: HOY, ...p }));
  return ids;
}

async function cliente(f: Fixture, key: string, nombre: string, telefono = "+54 11 5555-1234") {
  const c = f.asIdentity(key, { email: `${key}@cliente.com`, emailVerified: true, name: key });
  await c.mutation(ensureUser, {});
  await c.mutation(register, { nombre, politicaVersion: PRIVACY_POLICY_VERSION, telefono });
  return c;
}

type Cliente = Awaited<ReturnType<typeof cliente>>;
async function pedir(c: Cliente, platoId: Id<"viandaPlatos">, extra: Record<string, unknown> = {}) {
  await c.mutation(viandas.pedir, { platoId, guarnicion: "Puré", cantidad: 1, ...extra });
}

type Fila = { _id: Id<"orders">; estado: string; cantidad: number; cobrado: boolean };
const ordenes = (f: Fixture) => f.t.run((ctx) => ctx.db.query("orders").collect());
const plato = (f: Fixture, id: Id<"viandaPlatos">) => f.t.run((ctx) => ctx.db.get(id));
const pagosTodos = (f: Fixture) => f.t.run((ctx) => ctx.db.query("payments").collect());
/** `expectRejectedUnchanged` does not snapshot `payments`: this proves no payment row changed either. */
async function rechazadoSinPagos(f: Fixture, call: () => Promise<unknown>, code: string, message?: string) {
  const antes = await pagosTodos(f);
  await expectRejectedUnchanged(f, call, code, message);
  expect(await pagosTodos(f)).toEqual(antes);
}
const lista = (f: Fixture, who: "dueno" | "encargado" | "mozo" | "cocina" = "encargado") =>
  f.as(who).query(panel.lista, { fecha: HOY });
const auditoria = (f: Fixture) => f.t.run((ctx) => ctx.db.query("auditLog").collect());

describe("S5: lista del día", () => {
  it("lists orders by creation with customer, phone, plato, guarnición, pago and estado", async () => {
    const f = await setup();
    const [mila, tar] = await dia(f, [milanesa, tarta]);
    const ana = await cliente(f, "ana", "Ana Pérez");
    const beto = await cliente(f, "beto", "Beto Gómez", "11 4444-9999");
    await pedir(ana, mila, { cantidad: 2 });
    await pedir(beto, tar, { guarnicion: undefined });
    await pedir(beto, mila, { guarnicion: "Ensalada" });
    const r = await lista(f);
    expect(r.fecha).toBe(HOY);
    expect(r.cierre).toBe("11:00");
    expect(r.retiro).toEqual(retiro);
    expect(r.pedidos.map((p: { nombre: string; plato: string; franja: { desde: string } }) => [p.nombre, p.plato, p.franja.desde])).toEqual([
      ["Ana Pérez", "Milanesa", "12:00"],
      ["Beto Gómez", "Tarta de verdura", "12:00"],
      ["Beto Gómez", "Milanesa", "12:00"],
    ]);
    expect(r.pedidos[0]).toMatchObject({
      nombre: "Ana Pérez",
      telefono: "+541155551234",
      plato: "Milanesa",
      guarnicion: "Puré",
      cantidad: 2,
      franja: retiro,
      pago: "al_retirar",
      estado: "aceptado",
      cobrado: false,
      total: 1700000,
    });
    expect(r.pedidos[1]).not.toHaveProperty("guarnicion");
    expect(typeof r.pedidos[1].creadoEn).toBe("number");
  });

  it("a day without orders is empty; another day's orders are not listed", async () => {
    const f = await setup();
    expect(await lista(f)).toEqual({ fecha: HOY, cierre: "11:00", retiro, pedidos: [], totales: [] });
    const [mila] = await dia(f);
    await pedir(await cliente(f, "ana", "Ana Pérez"), mila);
    const otro = await f.as("encargado").query(panel.lista, { fecha: "2026-11-20" });
    expect(otro.pedidos).toEqual([]);
  });

  it("R6: totals sum only non-cancelled orders, per plato and guarnición", async () => {
    const f = await setup();
    const [mila, tar] = await dia(f, [milanesa, tarta]);
    const ana = await cliente(f, "ana", "Ana Pérez");
    const beto = await cliente(f, "beto", "Beto Gómez");
    await pedir(ana, mila, { cantidad: 2 });
    await pedir(beto, mila, { guarnicion: "Ensalada", cantidad: 3 });
    await pedir(beto, mila, { cantidad: 1 });
    await pedir(ana, tar, { guarnicion: undefined, cantidad: 2 });
    const cancelada = (await lista(f)).pedidos.find((p: Fila) => p.cantidad === 1);
    await f.as("encargado").mutation(panel.cancelar, { orderId: cancelada._id, motivo: "No vino" });
    const { pedidos, totales } = await lista(f);
    expect(pedidos.filter((p: Fila) => p.estado === "cancelado")).toHaveLength(1);
    expect(totales).toEqual([
      {
        plato: "Milanesa",
        cantidad: 5,
        guarniciones: [
          { guarnicion: "Puré", cantidad: 2 },
          { guarnicion: "Ensalada", cantidad: 3 },
        ],
      },
      // A plato without guarnición counts in its total with an empty guarniciones list.
      { plato: "Tarta de verdura", cantidad: 2, guarniciones: [] },
    ]);
  });

  it("the total amount is hidden for the kitchen role and shown to who sells or cancels", async () => {
    const f = await setup();
    const [mila] = await dia(f);
    await pedir(await cliente(f, "ana", "Ana Pérez"), mila);
    expect((await lista(f, "cocina")).pedidos[0]).not.toHaveProperty("total");
    expect((await lista(f, "mozo")).pedidos[0]).toHaveProperty("total", 850000);
    expect((await lista(f, "encargado")).pedidos[0]).toHaveProperty("total", 850000);
  });

  it("an invalid date is INVALID_INPUT; every command needs its permission, data unchanged", async () => {
    const f = await setup();
    const [mila] = await dia(f);
    await pedir(await cliente(f, "ana", "Ana Pérez"), mila);
    const [{ _id }] = (await lista(f)).pedidos;
    await expectRejectedUnchanged(f, f.as("encargado").query(panel.lista, { fecha: "2026-13-40" }), "INVALID_INPUT", MENSAJES_VIANDAS.fechaInvalida);
    await expectRejectedUnchanged(f, f.as("desactivado").query(panel.lista, { fecha: HOY }), "NOT_FOUND");
    await expectRejectedUnchanged(f, f.as("cocina").mutation(panel.cancelar, { orderId: _id, motivo: "x" }), "FORBIDDEN", MSG.noPermission);
    await expectRejectedUnchanged(f, f.as("mozo").mutation(panel.marcarListo, { orderId: _id }), "FORBIDDEN", MSG.noPermission);
    await expectRejectedUnchanged(f, f.as("cocina").mutation(panel.entregarYCobrar, { orderId: _id, medio: "efectivo" }), "FORBIDDEN", MSG.noPermission);
  });
});

describe("S12: marcar listo, entregar y cobrar", () => {
  it("aceptado → listo (kitchen) → entregado with a manual payment (who cancels loads it)", async () => {
    const f = await setup();
    const [mila] = await dia(f);
    await pedir(await cliente(f, "ana", "Ana Pérez"), mila);
    const [{ _id }] = (await lista(f)).pedidos;
    await expectRejectedUnchanged(f, f.as("encargado").mutation(panel.entregarYCobrar, { orderId: _id, medio: "efectivo" }), "INVALID_TRANSITION");
    await f.as("cocina").mutation(panel.marcarListo, { orderId: _id });
    expect((await lista(f)).pedidos[0]).toMatchObject({ estado: "listo", cobrado: false });
    await expectRejectedUnchanged(f, f.as("cocina").mutation(panel.marcarListo, { orderId: _id }), "INVALID_TRANSITION");
    await f.as("encargado").mutation(panel.entregarYCobrar, { orderId: _id, medio: "transferencia" });
    expect((await lista(f)).pedidos[0]).toMatchObject({ estado: "entregado", cobrado: true });
    const [order] = await ordenes(f);
    expect(order.vianda?.cobradoEn).toBeUndefined();
    expect(order.vianda?.cobradoPor).toBeUndefined();
    const pagos = await pagosTodos(f);
    expect(pagos).toHaveLength(1);
    expect(pagos[0]).toMatchObject({
      orderId: _id,
      medio: "transferencia",
      estado: "approved",
      monto: 850000,
      moneda: "ARS",
      registradoPor: f.users.encargado,
    });
    expect(pagos[0]!.creadoEn).toBeGreaterThanOrEqual(ar(`${HOY}T09:00`));
    expect(pagos[0]!.creadoEn).toBeLessThan(ar(`${HOY}T09:01`));
    expect(pagos[0]!.idempotencyKey).toMatch(/^manual:[0-9a-f]{32}$/);
    const rows = (await f.t.run((ctx) => ctx.db.query("auditLog").collect())).filter((r) => r.accion === "payments.register");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ entidad: "payments", entidadId: pagos[0]!._id });
    await rechazadoSinPagos(f, () => f.as("encargado").mutation(panel.entregarYCobrar, { orderId: _id, medio: "efectivo" }), "INVALID_TRANSITION");
  });

  it("the amount is precioUnitario × cantidad; a medio is required unless paid online; no duplicate on an already collected order", async () => {
    const f = await setup();
    const [mila] = await dia(f);
    await pedir(await cliente(f, "ana", "Ana Pérez"), mila, { cantidad: 2 });
    const [{ _id }] = (await lista(f)).pedidos;
    await f.as("cocina").mutation(panel.marcarListo, { orderId: _id });
    await rechazadoSinPagos(f, () => f.as("encargado").mutation(panel.entregarYCobrar, { orderId: _id }), "INVALID_INPUT", "Elegí cómo se cobró: efectivo o transferencia.");
    const ahora = Date.now();
    const previo = await f.t.run((ctx) =>
      ctx.db.insert("payments", { orderId: _id, monto: 1, moneda: "ARS", medio: "efectivo", estado: "partially_refunded", idempotencyKey: "manual:previo", creadoEn: ahora, actualizadoEn: ahora }),
    );
    await rechazadoSinPagos(f, () => f.as("encargado").mutation(panel.entregarYCobrar, { orderId: _id, medio: "efectivo" }), "CONFLICT", "Este pedido ya está cobrado.");
    await f.t.run((ctx) => ctx.db.delete(previo));
    await f.as("dueno").mutation(panel.entregarYCobrar, { orderId: _id, medio: "efectivo" });
    expect(await pagosTodos(f)).toMatchObject([{ monto: 2 * 850000, medio: "efectivo", registradoPor: f.users.dueno }]);
  });

  it("an order paid online is delivered without a manual payment (a medio is rejected); the list reads it cobrado", async () => {
    const f = await setup();
    const [mila] = await dia(f);
    await pedir(await cliente(f, "ana", "Ana Pérez"), mila);
    const [{ _id }] = (await lista(f)).pedidos;
    await f.as("cocina").mutation(panel.marcarListo, { orderId: _id });
    const [order] = await ordenes(f);
    await f.t.run((ctx) => ctx.db.patch(_id, { vianda: { ...order.vianda!, pago: "online", pagoAprobadoEn: ar(`${HOY}T08:30`) } }));
    await rechazadoSinPagos(f, () => f.as("encargado").mutation(panel.entregarYCobrar, { orderId: _id, medio: "efectivo" }), "INVALID_INPUT", "Este pedido ya está pagado online: no se registra otro cobro.");
    await f.as("encargado").mutation(panel.entregarYCobrar, { orderId: _id });
    expect((await ordenes(f))[0]!.estado).toBe("entregado");
    expect(await pagosTodos(f)).toEqual([]);
  });

  it("a legacy order with only cobradoEn reads cobrado and cannot be collected again", async () => {
    const f = await setup();
    const [mila] = await dia(f);
    await pedir(await cliente(f, "ana", "Ana Pérez"), mila);
    const [{ _id }] = (await lista(f)).pedidos;
    await f.as("cocina").mutation(panel.marcarListo, { orderId: _id });
    const [order] = await ordenes(f);
    await f.t.run((ctx) => ctx.db.patch(_id, { vianda: { ...order.vianda!, cobradoEn: ar(`${HOY}T08:00`) } }));
    expect((await lista(f)).pedidos[0]).toMatchObject({ cobrado: true });
    await rechazadoSinPagos(f, () => f.as("encargado").mutation(panel.entregarYCobrar, { orderId: _id, medio: "efectivo" }), "CONFLICT", "Este pedido ya está cobrado.");
  });

  it("a medio needs payments.register on top of orders.cancel", async () => {
    const f = await setup();
    const [mila] = await dia(f);
    await pedir(await cliente(f, "ana", "Ana Pérez"), mila);
    const [{ _id }] = (await lista(f)).pedidos;
    await f.as("cocina").mutation(panel.marcarListo, { orderId: _id });
    await f.t.run(async (ctx) => {
      const rol = await ctx.db.query("roles").withIndex("by_clave", (q) => q.eq("clave", "encargado")).unique();
      await ctx.db.patch(rol!._id, { permisos: rol!.permisos.filter((p) => p !== "payments.register") });
    });
    await rechazadoSinPagos(f, () => f.as("encargado").mutation(panel.entregarYCobrar, { orderId: _id, medio: "efectivo" }), "FORBIDDEN", MSG.noPermission);
  });

  it("a non-vianda or missing order is NOT_FOUND, unchanged", async () => {
    const f = await setup();
    const mesa = await f.t.run((ctx) => ctx.db.insert("orders", { canal: "mesa", estado: "aceptado" }));
    await expectRejectedUnchanged(f, f.as("cocina").mutation(panel.marcarListo, { orderId: mesa }), "NOT_FOUND");
    await expectRejectedUnchanged(f, f.as("encargado").mutation(panel.entregarYCobrar, { orderId: mesa, medio: "efectivo" }), "NOT_FOUND");
    await expectRejectedUnchanged(f, f.as("encargado").mutation(panel.cancelar, { orderId: mesa, motivo: "x" }), "NOT_FOUND");
    await f.t.run((ctx) => ctx.db.delete(mesa));
    await expectRejectedUnchanged(f, f.as("cocina").mutation(panel.marcarListo, { orderId: mesa }), "NOT_FOUND");
  });
});

describe("S7 S12: cancelar por el personal", () => {
  it("before the cierre frees the cupo, stores the motivo and writes the audit entry", async () => {
    const f = await setup();
    const [mila] = await dia(f);
    await pedir(await cliente(f, "ana", "Ana Pérez"), mila, { cantidad: 3 });
    expect((await plato(f, mila))?.reservados).toBe(3);
    const [{ _id }] = (await lista(f)).pedidos;
    await f.as("encargado").mutation(panel.cancelar, { orderId: _id, motivo: "  Sin stock de puré  " });
    expect((await plato(f, mila))?.reservados).toBe(0);
    expect((await lista(f)).pedidos[0]).toMatchObject({ estado: "cancelado", motivoCancelacion: "Sin stock de puré" });
    const filas = await auditoria(f);
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({ accion: "orders.cancel", entidad: "orders", entidadId: _id, motivo: "Sin stock de puré" });
  });

  it("rejects a blank or too long motivo, unchanged", async () => {
    const f = await setup();
    const [mila] = await dia(f);
    await pedir(await cliente(f, "ana", "Ana Pérez"), mila);
    const [{ _id }] = (await lista(f)).pedidos;
    await expectRejectedUnchanged(f, f.as("encargado").mutation(panel.cancelar, { orderId: _id, motivo: "   " }), "INVALID_INPUT", "Indicá el motivo.");
    await expectRejectedUnchanged(f, f.as("encargado").mutation(panel.cancelar, { orderId: _id, motivo: "a".repeat(501) }), "INVALID_INPUT");
  });

  it("R2: after the cierre it is rejected with the closed message, unchanged", async () => {
    const f = await setup();
    const [mila] = await dia(f);
    await pedir(await cliente(f, "ana", "Ana Pérez"), mila);
    const [{ _id }] = (await lista(f)).pedidos;
    vi.setSystemTime(ar(`${HOY}T11:00`));
    await expectRejectedUnchanged(f, f.as("encargado").mutation(panel.cancelar, { orderId: _id, motivo: "x" }), "CONFLICT", MENSAJES_VIANDAS.cancelarCerrado);
  });

  it("a changed cierre applies to the staff cancel", async () => {
    const f = await setup();
    const [mila] = await dia(f);
    await pedir(await cliente(f, "ana", "Ana Pérez"), mila);
    const [{ _id }] = (await lista(f)).pedidos;
    vi.setSystemTime(ar(`${HOY}T10:30`));
    await f.as("dueno").mutation(menu.guardarConfiguracion, { cierre: "10:00", retiro });
    expect((await lista(f)).cierre).toBe("10:00");
    await expectRejectedUnchanged(f, f.as("encargado").mutation(panel.cancelar, { orderId: _id, motivo: "x" }), "CONFLICT", MENSAJES_VIANDAS.cancelarCerrado);
  });

  it("only aceptado orders can be cancelled (a listo one is INVALID_TRANSITION)", async () => {
    const f = await setup();
    const [mila] = await dia(f);
    await pedir(await cliente(f, "ana", "Ana Pérez"), mila);
    const [{ _id }] = (await lista(f)).pedidos;
    await f.as("cocina").mutation(panel.marcarListo, { orderId: _id });
    await expectRejectedUnchanged(f, f.as("encargado").mutation(panel.cancelar, { orderId: _id, motivo: "x" }), "INVALID_TRANSITION");
  });

  it("the customer's own cancel still frees the cupo (previous behavior)", async () => {
    const f = await setup();
    const [mila] = await dia(f);
    const ana = await cliente(f, "ana", "Ana Pérez");
    await pedir(ana, mila);
    const [order] = await ordenes(f);
    await ana.mutation(viandas.cancelarCliente, { token: order.vianda!.token });
    expect((await plato(f, mila))?.reservados).toBe(0);
  });
});

describe("S14: un día completo", () => {
  it("load the menu, orders, list, listo and delivered", async () => {
    const f = await setup();
    const [mila, tar] = await dia(f, [milanesa, tarta]);
    const ana = await cliente(f, "ana", "Ana Pérez");
    const beto = await cliente(f, "beto", "Beto Gómez");
    await pedir(ana, mila, { cantidad: 2 });
    await pedir(beto, mila, { guarnicion: "Ensalada" });
    await pedir(beto, tar, { guarnicion: undefined });
    const antes = await lista(f);
    expect(antes.totales).toEqual([
      { plato: "Milanesa", cantidad: 3, guarniciones: [{ guarnicion: "Puré", cantidad: 2 }, { guarnicion: "Ensalada", cantidad: 1 }] },
      { plato: "Tarta de verdura", cantidad: 1, guarniciones: [] },
    ]);
    for (const p of antes.pedidos) await f.as("cocina").mutation(panel.marcarListo, { orderId: p._id });
    vi.setSystemTime(ar(`${HOY}T12:10`));
    for (const p of antes.pedidos) await f.as("encargado").mutation(panel.entregarYCobrar, { orderId: p._id, medio: "efectivo" });
    const despues = await lista(f);
    expect(despues.pedidos.every((p: Fila) => p.estado === "entregado" && p.cobrado)).toBe(true);
    expect(despues.totales).toEqual(antes.totales);
    expect((await plato(f, mila))?.reservados).toBe(3);
  });
});
