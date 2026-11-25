// @vitest-environment edge-runtime
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { expectError, MSG } from "./_test/access.fixture";
import {
  agua,
  api,
  auditDe,
  base,
  cuenta,
  descuentosDe,
  enviar,
  flan,
  identidad,
  itemsDe,
  milanesa,
  pagarPedido,
  rechazado,
  salon,
} from "./_test/descuentos.helper";

/** descuentos-puntuales T1 (S1–S9): the discount API, totals, audit and owner aviso. */

const MSG_DESC = {
  clave: "La clave de envío no es válida.",
  claveUsada: "Esa clave de envío ya se usó en otra mesa.",
  sinSesion: "La mesa no está abierta.",
  porcentaje: "El porcentaje tiene que estar entre 1 y 100.",
  monto: "El monto tiene que ser un importe entero mayor a 0.",
  montoExcede: "El monto no puede superar lo que se descuenta.",
  motivo: "Indicá el motivo del descuento.",
  autorizador: "Elegí a alguien que pueda autorizar descuentos.",
  itemPagado: "Ese ítem ya está pagado: no se le puede aplicar un descuento.",
  nadaPendiente: "No hay nada pendiente de pago para descontar.",
  itemAnulado: "Ese ítem está anulado.",
  alcance: "Elegí si el descuento es sobre la cuenta o sobre un ítem.",
  anularPagado: "No se puede anular: lo que alcanza este descuento ya está pagado.",
} as const;

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("S1 S5: scope and exact split", () => {
  it("a whole-bill percentage reduces the bill and marks every item", async () => {
    const { f, c, mesa3 } = await salon();
    await enviar(f, mesa3, [flan(c), agua(c)]);
    await enviar(f, mesa3, [milanesa(c)]);
    const { id } = await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno));
    const b = await cuenta(f, mesa3);
    expect(b).toMatchObject({ consumo: 2250000, descuentos: 337500, pagado: 0, enProceso: 0, saldo: 1912500 });
    expect(b.items.map((i) => i.descuento)).toEqual([45000, 22500, 270000]);
    identidad(b);
    expect(await descuentosDe(f)).toMatchObject([
      { _id: id, alcance: "sesion", tipo: "porcentaje", valor: 15, motivo: "Familia del dueño", estado: "aplicado", aplicadoPor: f.users.mozo, autorizadoPor: f.users.dueno },
    ]);
  });

  it("a monto on one item only touches that item", async () => {
    const { f, c, mesa3 } = await salon();
    const o = await enviar(f, mesa3, [flan(c), agua(c)]);
    const [item] = await itemsDe(f, o);
    await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { alcance: "item", itemId: item._id, tipo: "monto", valor: 50000, motivo: "Promo empanadas" }));
    const b = await cuenta(f, mesa3);
    expect(b.items.map((i) => i.descuento)).toEqual([50000, 0]);
    expect(b).toMatchObject({ consumo: 450000, descuentos: 50000, saldo: 400000 });
    identidad(b);
  });

  it("15 % over several items adds up exactly to the discount", async () => {
    const { f, c, mesa3 } = await salon();
    const o = await enviar(f, mesa3, [flan(c), agua(c), milanesa(c)]);
    const precios = [1001, 1002, 7997];
    await f.t.run(async (ctx) => {
      const items = (await ctx.db.query("orderItems").collect()).filter((i) => i.orderId === o);
      for (const [k, i] of items.entries()) await ctx.db.patch(i._id, { precioUnitario: precios[k], cantidad: 1 });
    });
    await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno));
    const b = await cuenta(f, mesa3);
    expect(b.consumo).toBe(10000);
    expect(b.descuentos).toBe(1500);
    // Exact shares 150,15 · 150,3 · 1199,55: floors add 1499, the missing cent goes to the largest remainder.
    expect(b.items.map((i) => i.descuento)).toEqual([150, 150, 1200]);
    expect(b.items.reduce((a, i) => a + (i.descuento ?? 0), 0)).toBe(1500);
    identidad(b);
  });

  it("two discounts never take an item below 0", async () => {
    const { f, c, mesa3 } = await salon();
    const o = await enviar(f, mesa3, [agua(c)]);
    const [item] = await itemsDe(f, o);
    await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { alcance: "item", itemId: item._id, tipo: "monto", valor: 100000 }));
    await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { tipo: "porcentaje", valor: 100 }));
    const b = await cuenta(f, mesa3);
    expect(b.items[0].descuento).toBe(150000);
    expect(b).toMatchObject({ consumo: 150000, descuentos: 150000, saldo: 0 });
    // Nothing left to discount: a third one is rejected.
    await rechazado(f, () => f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno)), "CONFLICT", MSG_DESC.nadaPendiente);
  });

  it("orders:obtener carries the discount of the order in its totals", async () => {
    const { f, c, mesa3 } = await salon();
    const o1 = await enviar(f, mesa3, [flan(c)]);
    const o2 = await enviar(f, mesa3, [agua(c)]);
    await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { tipo: "porcentaje", valor: 10 }));
    expect((await f.as("mozo").query(api.obtener, { orderId: o1 })).totales).toEqual({ consumo: 300000, descuentos: 30000, total: 270000, cobrado: 0, devuelto: 0, saldo: 270000 });
    expect((await f.as("mozo").query(api.obtener, { orderId: o2 })).totales).toEqual({ consumo: 150000, descuentos: 15000, total: 135000, cobrado: 0, devuelto: 0, saldo: 135000 });
  });

  it("the diner sees the discount at once (same bill as the waiter)", async () => {
    const { f, c, mesa3 } = await salon();
    await enviar(f, mesa3, [flan(c)]);
    await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { tipo: "monto", valor: 100000 }));
    expect(await cuenta(f, mesa3)).toMatchObject({ descuentos: 100000, saldo: 200000 });
  });
});

describe("S4: lo ya pagado no se descuenta", () => {
  it("15 % sobre una cuenta con un ítem ya pagado → solo sobre lo pendiente.", async () => {
    const { f, c, mesa3 } = await salon();
    const pagada = await enviar(f, mesa3, [flan(c)]);
    await enviar(f, mesa3, [agua(c), milanesa(c)]);
    await pagarPedido(f, pagada, 300000);
    await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno));
    const b = await cuenta(f, mesa3);
    expect(b.items.map((i) => i.descuento)).toEqual([0, 22500, 270000]);
    expect(b).toMatchObject({ consumo: 2250000, descuentos: 292500, pagado: 300000, enProceso: 0, saldo: 1657500 });
    identidad(b);
  });

  it("the table can then be collected for exactly the discounted saldo", async () => {
    const { f, c, mesa3 } = await salon();
    const pagada = await enviar(f, mesa3, [flan(c)]);
    await enviar(f, mesa3, [agua(c), milanesa(c)]);
    await pagarPedido(f, pagada, 300000);
    await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno));
    expect(await f.as("mozo").mutation(api.cobrar, { mesaId: mesa3, medio: "efectivo" })).toEqual({ pagos: 1, total: 1657500 });
    const b = await cuenta(f, mesa3);
    expect(b).toMatchObject({ pagado: 1957500, saldo: 0, descuentos: 292500 });
    expect(b.items.every((i) => i.pagado)).toBe(true);
    identidad(b);
  });

  it("a whole-bill discount with nothing unpaid is rejected", async () => {
    const { f, c, mesa3 } = await salon();
    const o = await enviar(f, mesa3, [flan(c)]);
    await pagarPedido(f, o, 300000);
    await rechazado(f, () => f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno)), "CONFLICT", MSG_DESC.nadaPendiente);
  });

  it("a discount on an item already paid is rejected", async () => {
    const { f, c, mesa3 } = await salon();
    const o = await enviar(f, mesa3, [flan(c)]);
    const [item] = await itemsDe(f, o);
    await pagarPedido(f, o, 300000);
    await rechazado(f, () => f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { alcance: "item", itemId: item._id })), "CONFLICT", MSG_DESC.itemPagado);
  });

  it("a discount on a voided item is rejected", async () => {
    const { f, c, mesa3 } = await salon();
    const o = await enviar(f, mesa3, [flan(c), agua(c)]);
    const [item] = await itemsDe(f, o);
    await f.as("encargado").mutation(api.anularItem, { itemId: item._id, motivo: "error" });
    await rechazado(f, () => f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { alcance: "item", itemId: item._id })), "CONFLICT", MSG_DESC.itemAnulado);
  });

  it("a whole-bill discount skips voided items", async () => {
    const { f, c, mesa3 } = await salon();
    const o = await enviar(f, mesa3, [flan(c), agua(c)]);
    const [item] = await itemsDe(f, o);
    await f.as("encargado").mutation(api.anularItem, { itemId: item._id, motivo: "error" });
    await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno));
    expect(await cuenta(f, mesa3)).toMatchObject({ consumo: 150000, descuentos: 22500, saldo: 127500 });
  });

  it("a discount on an item of another table is not found", async () => {
    const { f, c, mesa3, mesa5 } = await salon();
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa5, comensales: 1 });
    const o = await enviar(f, mesa5, [flan(c)]);
    const [item] = await itemsDe(f, o);
    await rechazado(f, () => f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { alcance: "item", itemId: item._id })), "NOT_FOUND");
  });
});

describe("S7: validations", () => {
  it.each([0, 101, -5, Number.NaN])("porcentaje %s is rejected", async (valor) => {
    const { f, c, mesa3 } = await salon();
    await enviar(f, mesa3, [flan(c)]);
    await rechazado(f, () => f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { valor })), "INVALID_INPUT", MSG_DESC.porcentaje);
  });

  it("porcentaje 1 and 100 are accepted", async () => {
    const { f, c, mesa3 } = await salon();
    await enviar(f, mesa3, [flan(c)]);
    await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { valor: 1 }));
    await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { valor: 100 }));
    expect(await cuenta(f, mesa3)).toMatchObject({ descuentos: 300000, saldo: 0 });
  });

  it.each([0, -1, 10.5])("monto %s is rejected", async (valor) => {
    const { f, c, mesa3 } = await salon();
    await enviar(f, mesa3, [flan(c)]);
    await rechazado(f, () => f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { tipo: "monto", valor })), "INVALID_INPUT", MSG_DESC.monto);
  });

  it("a monto above what it affects is rejected; equal to it is accepted", async () => {
    const { f, c, mesa3 } = await salon();
    const o = await enviar(f, mesa3, [flan(c), agua(c)]);
    const [item] = await itemsDe(f, o);
    await rechazado(f, () => f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { alcance: "item", itemId: item._id, tipo: "monto", valor: 300001 })), "INVALID_INPUT", MSG_DESC.montoExcede);
    await rechazado(f, () => f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { tipo: "monto", valor: 450001 })), "INVALID_INPUT", MSG_DESC.montoExcede);
    await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { tipo: "monto", valor: 450000 }));
    expect(await cuenta(f, mesa3)).toMatchObject({ descuentos: 450000, saldo: 0 });
  });

  it("the monto limit is what is left after earlier discounts", async () => {
    const { f, c, mesa3 } = await salon();
    await enviar(f, mesa3, [flan(c)]);
    await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { tipo: "monto", valor: 200000 }));
    await rechazado(f, () => f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { tipo: "monto", valor: 100001 })), "INVALID_INPUT", MSG_DESC.montoExcede);
  });

  it("alcance item needs an item; alcance sesion takes none", async () => {
    const { f, c, mesa3 } = await salon();
    const o = await enviar(f, mesa3, [flan(c)]);
    const [item] = await itemsDe(f, o);
    await rechazado(f, () => f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { alcance: "item" })), "INVALID_INPUT", MSG_DESC.alcance);
    await rechazado(f, () => f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { itemId: item._id })), "INVALID_INPUT", MSG_DESC.alcance);
  });

  it("a table without an open session or a bad id is rejected", async () => {
    const { f, c, mesa3, mesa5 } = await salon();
    const o = await enviar(f, mesa3, [flan(c)]);
    await rechazado(f, () => f.as("mozo").mutation(api.aplicar, base(mesa5, f.users.dueno)), "CONFLICT", MSG_DESC.sinSesion);
    await rechazado(f, () => f.as("mozo").mutation(api.aplicar, base(o as never, f.users.dueno)), "NOT_FOUND");
  });
});

describe("S3 R1: motivo and authorizer", () => {
  it.each(["", "   "])("a missing motivo (%j) is rejected", async (motivo) => {
    const { f, c, mesa3 } = await salon();
    await enviar(f, mesa3, [flan(c)]);
    await rechazado(f, () => f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { motivo })), "INVALID_INPUT", MSG_DESC.motivo);
  });

  it("autorizadoPor must hold discounts.approve and be active", async () => {
    const { f, c, mesa3 } = await salon();
    await enviar(f, mesa3, [flan(c)]);
    for (const u of [f.users.mozo, f.users.cocina, f.users.desactivado, f.users.sinMembresia]) {
      await rechazado(f, () => f.as("mozo").mutation(api.aplicar, base(mesa3, u)), "INVALID_INPUT", MSG_DESC.autorizador);
    }
  });

  it("the list of authorizers is the bar's active users with discounts.approve", async () => {
    const { f } = await salon();
    const nombres = async () => (await f.as("mozo").query(api.autorizadores, {})).map((u) => u.nombre).sort();
    const lista = await f.as("mozo").query(api.autorizadores, {});
    expect(await nombres()).toEqual(["dueno", "encargado", "gestor"]);
    expect(Object.keys(lista[0]).sort()).toEqual(["_id", "nombre"]);
    // An extra permission also makes someone an authorizer.
    await f.t.run((ctx) => ctx.db.patch(f.memberships.mozo, { permisosExtra: ["discounts.approve"] }));
    expect(await nombres()).toEqual(["dueno", "encargado", "gestor", "mozo"]);
    await f.t.run((ctx) => ctx.db.patch(f.memberships.encargado, { estado: "desactivada" }));
    expect(await nombres()).toEqual(["dueno", "gestor", "mozo"]);
  });

  it("the encargado can authorize", async () => {
    const { f, c, mesa3 } = await salon();
    await enviar(f, mesa3, [flan(c)]);
    await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.encargado));
    expect(await descuentosDe(f)).toHaveLength(1);
  });

  it("without discounts.apply every function is forbidden and nothing changes", async () => {
    const { f, c, mesa3 } = await salon();
    await enviar(f, mesa3, [flan(c)]);
    const { id } = await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno));
    await rechazado(f, () => f.as("cocina").mutation(api.aplicar, base(mesa3, f.users.dueno)), "FORBIDDEN", MSG.noPermission);
    await rechazado(f, () => f.as("cocina").mutation(api.anular, { discountId: id }), "FORBIDDEN", MSG.noPermission);
    await expectError(f.as("cocina").query(api.deSesion, { mesaId: mesa3 }), "FORBIDDEN", MSG.noPermission);
    await expectError(f.as("cocina").query(api.autorizadores, {}), "FORBIDDEN", MSG.noPermission);
    // A deactivated member or a user without membership is turned away too.
    for (const who of ["desactivado", "sinMembresia"] as const) {
      await rechazado(f, () => f.as(who).mutation(api.aplicar, base(mesa3, f.users.dueno)), "NOT_FOUND");
      await rechazado(f, () => f.as(who).mutation(api.anular, { discountId: id }), "NOT_FOUND");
    }
  });

  it("apply is audited with motivo and autorizadoPor", async () => {
    const { f, c, mesa3, sessionId } = await salon();
    await enviar(f, mesa3, [flan(c)]);
    const { id } = await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.encargado, { tipo: "monto", valor: 1000, motivo: "  Cumpleaños " }));
    const [row, ...rest] = await auditDe(f, "discounts.apply");
    expect(rest).toEqual([]);
    expect(row).toMatchObject({
      userId: f.users.mozo,
      entidad: "discounts",
      entidadId: id,
      antes: null,
      despues: { sessionId, alcance: "sesion", tipo: "monto", valor: 1000, estado: "aplicado" },
      motivo: "Cumpleaños",
      autorizadoPor: f.users.encargado,
    });
  });
});

describe("S6: idempotent", () => {
  it("Doble envío → un descuento.", async () => {
    const { f, c, mesa3 } = await salon();
    await enviar(f, mesa3, [flan(c)]);
    const args = base(mesa3, f.users.dueno);
    const a = await f.as("mozo").mutation(api.aplicar, args);
    const antes = await descuentosDe(f);
    const b = await f.as("mozo").mutation(api.aplicar, args);
    expect(b).toEqual(a);
    expect(await descuentosDe(f)).toEqual(antes);
    expect(await auditDe(f, "discounts.apply")).toHaveLength(1);
    expect(await cuenta(f, mesa3)).toMatchObject({ descuentos: 45000 });
  });

  it("a retry still answers after the session closed", async () => {
    const { f, c, mesa3, sessionId } = await salon();
    const o = await enviar(f, mesa3, [flan(c)]);
    const args = base(mesa3, f.users.dueno);
    const a = await f.as("mozo").mutation(api.aplicar, args);
    await pagarPedido(f, o, 255000);
    await f.as("mozo").mutation(api.cerrar, { sessionId });
    expect(await f.as("mozo").mutation(api.aplicar, args)).toEqual(a);
    expect(await descuentosDe(f)).toHaveLength(1);
  });

  it("the same clave from another table is a conflict", async () => {
    const { f, c, mesa3, mesa5 } = await salon();
    await enviar(f, mesa3, [flan(c)]);
    await f.as("mozo").mutation(api.abrir, { mesaId: mesa5, comensales: 1 });
    await enviar(f, mesa5, [flan(c)]);
    const args = base(mesa3, f.users.dueno);
    await f.as("mozo").mutation(api.aplicar, args);
    await rechazado(f, () => f.as("mozo").mutation(api.aplicar, { ...args, mesaId: mesa5 }), "CONFLICT", MSG_DESC.claveUsada);
  });

  it("a malformed clave is rejected", async () => {
    const { f, c, mesa3 } = await salon();
    await enviar(f, mesa3, [flan(c)]);
    await rechazado(f, () => f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { clave: "corta" })), "INVALID_INPUT", MSG_DESC.clave);
  });
});

describe("S2 S4: list and void", () => {
  it("lists the session's discounts with their effective amount, oldest first", async () => {
    const { f, c, mesa3 } = await salon();
    const o = await enviar(f, mesa3, [flan(c), agua(c)]);
    const [item] = await itemsDe(f, o);
    await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { alcance: "item", itemId: item._id, tipo: "monto", valor: 50000 }));
    await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno));
    const lista = await f.as("mozo").query(api.deSesion, { mesaId: mesa3 });
    expect(lista).toMatchObject([
      { alcance: "item", itemId: item._id, itemNombre: "Flan", tipo: "monto", valor: 50000, monto: 50000, estado: "aplicado", anulable: true, aplicadoPor: { _id: f.users.mozo, nombre: "mozo" }, autorizadoPor: { _id: f.users.dueno, nombre: "dueno" } },
      { alcance: "sesion", itemId: null, itemNombre: null, tipo: "porcentaje", valor: 15, monto: 67500, estado: "aplicado", anulable: true },
    ]);
    expect(await f.as("mozo").query(api.deSesion, { mesaId: "no-es-una-mesa" })).toEqual([]);
  });

  it("voiding restores the totals, keeps the row and audits it", async () => {
    const { f, c, mesa3 } = await salon();
    await enviar(f, mesa3, [flan(c)]);
    const { id } = await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno));
    await f.as("mozo").mutation(api.anular, { discountId: id, motivo: "Se cargó mal" });
    expect(await cuenta(f, mesa3)).toMatchObject({ descuentos: 0, saldo: 300000 });
    const [d] = await descuentosDe(f);
    expect(d).toMatchObject({ estado: "anulado", anuladoPor: f.users.mozo, motivoAnulacion: "Se cargó mal" });
    expect(typeof d.anuladoEn).toBe("number");
    const [row, ...rest] = await auditDe(f, "discounts.void");
    expect(rest).toEqual([]);
    expect(row).toMatchObject({ userId: f.users.mozo, entidad: "discounts", entidadId: id, antes: { estado: "aplicado" }, despues: { estado: "anulado" }, motivo: "Se cargó mal" });
    const [v] = await f.as("mozo").query(api.deSesion, { mesaId: mesa3 });
    expect(v).toMatchObject({ estado: "anulado", anulable: false });
  });

  it("only aplicado counts: pendiente_aprobacion, rechazado and anulado rows change no total", async () => {
    const { f, c, mesa3 } = await salon();
    await enviar(f, mesa3, [flan(c)]);
    const { id } = await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno));
    const [d] = await descuentosDe(f);
    const { _id, _creationTime, ...fila } = d;
    for (const estado of ["pendiente_aprobacion", "rechazado"] as const) {
      await f.t.run((ctx) => ctx.db.insert("discounts", { ...fila, estado, idempotencyKey: `otra-${estado}-abcdefghij` }));
    }
    expect(await cuenta(f, mesa3)).toMatchObject({ descuentos: 45000, saldo: 255000 });
    const lista = await f.as("mozo").query(api.deSesion, { mesaId: mesa3 });
    expect(lista.map((x) => [x.estado, x.monto, x.anulable])).toEqual([
      ["aplicado", 45000, true],
      ["pendiente_aprobacion", 0, false],
      ["rechazado", 0, false],
    ]);
    // Voiding anything but an aplicado one is an invalid transition.
    const pendiente = lista[1]._id;
    await rechazado(f, () => f.as("mozo").mutation(api.anular, { discountId: pendiente }), "INVALID_TRANSITION");
    expect(_id).toBe(id);
  });

  it("a voided discount cannot be voided twice", async () => {
    const { f, c, mesa3 } = await salon();
    await enviar(f, mesa3, [flan(c)]);
    const { id } = await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno));
    await f.as("mozo").mutation(api.anular, { discountId: id });
    await rechazado(f, () => f.as("mozo").mutation(api.anular, { discountId: id }), "INVALID_TRANSITION");
  });

  it("void after the affected item is paid is rejected", async () => {
    const { f, c, mesa3 } = await salon();
    const o = await enviar(f, mesa3, [flan(c)]);
    const { id } = await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno));
    await pagarPedido(f, o, 255000);
    await rechazado(f, () => f.as("mozo").mutation(api.anular, { discountId: id }), "CONFLICT", MSG_DESC.anularPagado);
    const [v] = await f.as("mozo").query(api.deSesion, { mesaId: mesa3 });
    expect(v.anulable).toBe(false);
  });

  it("a whole-bill discount can be voided while only unaffected items are paid", async () => {
    const { f, c, mesa3 } = await salon();
    const pagada = await enviar(f, mesa3, [flan(c)]);
    await pagarPedido(f, pagada, 300000);
    await enviar(f, mesa3, [agua(c)]);
    const { id } = await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno));
    await f.as("mozo").mutation(api.anular, { discountId: id });
    expect(await cuenta(f, mesa3)).toMatchObject({ descuentos: 0, pagado: 300000, saldo: 150000 });
  });

  it("an unknown discount is not found", async () => {
    const { f, c, mesa3 } = await salon();
    await enviar(f, mesa3, [flan(c)]);
    const { id } = await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno));
    await f.t.run((ctx) => ctx.db.delete(id));
    await rechazado(f, () => f.as("mozo").mutation(api.anular, { discountId: id }), "NOT_FOUND");
  });

  it("a later void of an item keeps the invariant (the discount shrinks with the item)", async () => {
    const { f, c, mesa3 } = await salon();
    const o = await enviar(f, mesa3, [flan(c), agua(c)]);
    await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno));
    const [item] = await itemsDe(f, o);
    await f.as("encargado").mutation(api.anularItem, { itemId: item._id, motivo: "error" });
    const b = await cuenta(f, mesa3);
    expect(b).toMatchObject({ consumo: 150000, descuentos: 22500, saldo: 127500 });
    identidad(b);
  });
});

describe("S8: aviso al dueño", () => {
  type F = Awaited<ReturnType<typeof salon>>["f"];
  const suscribir = (f: F) =>
    f.t.run(async (ctx) => {
      for (const [k, userId] of Object.values(f.users).entries()) {
        await ctx.db.insert("pushSubscriptions", { userId, endpoint: `https://fcm.googleapis.com/fcm/send/${k}`, p256dh: "abc", auth: "def", creadoEn: 0 });
      }
    });
  const entregas = (f: F) =>
    f.t.run(async (ctx) => (await ctx.db.query("notificationDeliveries").collect()).filter((r) => r.clave.startsWith("descuento.")));

  it("queues one aviso for the active owners only, without amounts or motivo", async () => {
    const { f, c, mesa3 } = await salon();
    await suscribir(f);
    await enviar(f, mesa3, [flan(c)]);
    const { id } = await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.encargado, { tipo: "monto", valor: 12345, motivo: "Secreto familiar" }));
    const rows = await entregas(f);
    expect(rows.map((r) => r.userId)).toEqual([f.users.dueno]);
    expect(rows[0]).toMatchObject({ clave: `descuento.aplicado:${id}`, titulo: "Descuento cargado", cuerpo: "Mesa 3 · Descuento sobre la cuenta", estado: "pendiente" });
    expect(rows[0].cuerpo + rows[0].titulo).not.toMatch(/12345|123,45|Secreto/);
  });

  it("an item discount says so; a retry does not queue a second aviso", async () => {
    const { f, c, mesa3 } = await salon();
    await suscribir(f);
    const o = await enviar(f, mesa3, [flan(c)]);
    const [item] = await itemsDe(f, o);
    const args = base(mesa3, f.users.dueno, { alcance: "item", itemId: item._id });
    await f.as("mozo").mutation(api.aplicar, args);
    await f.as("mozo").mutation(api.aplicar, args);
    const rows = await entregas(f);
    expect(rows).toHaveLength(1);
    expect(rows[0].cuerpo).toBe("Mesa 3 · Descuento sobre un ítem");
  });

  it("a rejected discount queues nothing", async () => {
    const { f, c, mesa3 } = await salon();
    await suscribir(f);
    await enviar(f, mesa3, [flan(c)]);
    await rechazado(f, () => f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { valor: 0 })), "INVALID_INPUT", MSG_DESC.porcentaje);
    expect(await entregas(f)).toEqual([]);
  });

  it("an owner without a push channel gets none (avisos R2 stays as is)", async () => {
    const { f, c, mesa3 } = await salon();
    await enviar(f, mesa3, [flan(c)]);
    await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno));
    expect(await entregas(f)).toEqual([]);
  });
});
