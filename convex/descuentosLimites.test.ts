// @vitest-environment edge-runtime
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { expectError, MSG } from "./_test/access.fixture";
import {
  api,
  auditDe,
  base,
  cuenta,
  descuentosDe,
  enviar,
  estado,
  flan,
  identidad,
  itemsDe,
  pagarPedido,
  rechazado,
  salon,
} from "./_test/descuentos.helper";

/** descuentos-puntuales T2 (S10): per-role limit, pending approval, approve/reject, limits config. */

type F = Awaited<ReturnType<typeof salon>>["f"];

const MSG_LIM = {
  rol: "Ese rol no existe.",
  repetido: "Cada rol puede figurar una sola vez.",
  porcentaje: "El porcentaje máximo tiene que estar entre 1 y 100.",
  monto: "El monto máximo tiene que ser un importe entero mayor a 0.",
  pagado: "No se puede aprobar: lo que alcanza este descuento ya está pagado.",
  excede: "No se puede aprobar: el monto supera lo que queda por descontar.",
  sinSesion: "La mesa no está abierta.",
  nadaPendiente: "No hay nada pendiente de pago para descontar.",
} as const;

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

/** Mozo limit: 10 % or $1.000 (100000 cents). */
const limitar = (f: F, activo = true, extra: Record<string, unknown> = {}) =>
  f.as("dueno").mutation(api.guardarLimites, { activo, roles: [{ rol: "mozo", porcentajeMax: 10, montoMax: 100000, ...extra }] });

const suscribir = (f: F) =>
  f.t.run(async (ctx) => {
    for (const [k, userId] of Object.values(f.users).entries()) {
      await ctx.db.insert("pushSubscriptions", { userId, endpoint: `https://fcm.googleapis.com/fcm/send/${k}`, p256dh: "abc", auth: "def", creadoEn: 0 });
    }
  });
const entregas = (f: F) =>
  f.t.run(async (ctx) => (await ctx.db.query("notificationDeliveries").collect()).filter((r) => r.clave.startsWith("descuento.")));

/** A table with a flan (300000), limits on, and a pending 20 % by the mozo. */
async function conPendiente(extra: Record<string, unknown> = {}) {
  const s = await salon();
  const orderId = await enviar(s.f, s.mesa3, [flan(s.c)]);
  await limitar(s.f);
  const { id } = await s.f.as("mozo").mutation(api.aplicar, base(s.mesa3, s.f.users.encargado, { valor: 20, ...extra }));
  return { ...s, orderId, id };
}

describe("S10 R2: the limit decides aplicado or pendiente", () => {
  it("switch off (even with limits stored): aplicado as in T1", async () => {
    const { f, c, mesa3 } = await salon();
    await enviar(f, mesa3, [flan(c)]);
    await limitar(f, false);
    const { id } = await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { valor: 100 }));
    expect(await descuentosDe(f)).toMatchObject([{ _id: id, estado: "aplicado" }]);
    expect((await cuenta(f, mesa3)).descuentos).toBe(300000);
  });

  it("switch on, over the percentage: pendiente, totals unchanged, approvers get an aviso without amounts", async () => {
    const { f, c, mesa3 } = await salon();
    await suscribir(f);
    await enviar(f, mesa3, [flan(c)]);
    await limitar(f);
    const { id } = await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.encargado, { valor: 20, motivo: "Secreto familiar" }));
    expect(await descuentosDe(f)).toMatchObject([{ _id: id, estado: "pendiente_aprobacion", aplicadoPor: f.users.mozo }]);
    const b = await cuenta(f, mesa3);
    expect(b).toMatchObject({ consumo: 300000, descuentos: 0, saldo: 300000 });
    identidad(b);
    const rows = await entregas(f);
    // Every active user with discounts.approve: dueno, encargado and gestor (encargado + extra); never the mozo.
    expect(rows.map((r) => r.userId).sort()).toEqual([f.users.dueno, f.users.encargado, f.users.gestor].sort());
    for (const r of rows) {
      expect(r).toMatchObject({ clave: `descuento.pendiente:${id}`, titulo: "Descuento para aprobar", cuerpo: "Mesa 3 · Descuento sobre la cuenta" });
      expect(r.cuerpo + r.titulo).not.toMatch(/20|Secreto/);
    }
    expect(await auditDe(f, "discounts.apply")).toMatchObject([{ despues: { estado: "pendiente_aprobacion" } }]);
  });

  it("under both limits: aplicado; a monto over the amount limit or whose percentage is over: pendiente", async () => {
    const { f, c, mesa3 } = await salon();
    await enviar(f, mesa3, [flan(c)]);
    await limitar(f);
    const call = (extra: Record<string, unknown>) => f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, extra));
    const bajo = await call({ valor: 10 });
    const montoBajo = await call({ tipo: "monto", valor: 20000 });
    const montoAlto = await call({ tipo: "monto", valor: 150000 });
    const montoPct = await call({ tipo: "monto", valor: 60000 }); // 60000 of 300000 is 20 %
    const estados = new Map((await descuentosDe(f)).map((d) => [d._id, d.estado]));
    expect(estados.get(bajo.id)).toBe("aplicado");
    expect(estados.get(montoBajo.id)).toBe("aplicado");
    expect(estados.get(montoAlto.id)).toBe("pendiente_aprobacion");
    expect(estados.get(montoPct.id)).toBe("pendiente_aprobacion");
  });

  it("the amount of a percentage counts too: a 10 % that is over the amount limit is pendiente", async () => {
    const { f, c, mesa3 } = await salon();
    await enviar(f, mesa3, [flan(c, 5)]); // 1.500.000: 10 % = 150000 > 100000
    await limitar(f);
    const { id } = await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { valor: 10 }));
    expect((await descuentosDe(f)).find((d) => d._id === id)?.estado).toBe("pendiente_aprobacion");
  });

  it("a role without a configured limit is not limited; a limit with only one bound checks only that bound", async () => {
    const { f, c, mesa3 } = await salon();
    await enviar(f, mesa3, [flan(c)]);
    await f.as("dueno").mutation(api.guardarLimites, { activo: true, roles: [{ rol: "mozo", porcentajeMax: 50 }] });
    await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { valor: 40 }));
    await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { valor: 60 }));
    await f.as("dueno").mutation(api.guardarLimites, { activo: true, roles: [{ rol: "cocina", porcentajeMax: 5 }] });
    await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, { valor: 90 }));
    expect((await descuentosDe(f)).map((d) => d.estado)).toEqual(["aplicado", "pendiente_aprobacion", "aplicado"]);
  });

  it("a holder of discounts.approve is never limited", async () => {
    const { f, c, mesa3 } = await salon();
    await enviar(f, mesa3, [flan(c)]);
    await f.as("dueno").mutation(api.guardarLimites, { activo: true, roles: [{ rol: "encargado", porcentajeMax: 1 }, { rol: "dueno", porcentajeMax: 1 }] });
    await f.as("encargado").mutation(api.aplicar, base(mesa3, f.users.dueno, { valor: 50 }));
    await f.as("dueno").mutation(api.aplicar, base(mesa3, f.users.encargado, { valor: 50 }));
    expect((await descuentosDe(f)).map((d) => d.estado)).toEqual(["aplicado", "aplicado"]);
  });

  it("a retry of a pending one returns the same id: one row, one aviso per approver, one audit", async () => {
    const { f, c, mesa3 } = await salon();
    await suscribir(f);
    await enviar(f, mesa3, [flan(c)]);
    await limitar(f);
    const args = base(mesa3, f.users.dueno, { valor: 20 });
    const a = await f.as("mozo").mutation(api.aplicar, args);
    const b = await f.as("mozo").mutation(api.aplicar, args);
    expect(b).toEqual(a);
    expect(await descuentosDe(f)).toHaveLength(1);
    expect(await entregas(f)).toHaveLength(3);
    expect(await auditDe(f, "discounts.apply")).toHaveLength(1);
  });

  it("deSesion shows pending and rejected with monto 0 and not anulable", async () => {
    const { f, mesa3, id } = await conPendiente();
    const [p] = await f.as("mozo").query(api.deSesion, { mesaId: mesa3 });
    expect(p).toMatchObject({ _id: id, estado: "pendiente_aprobacion", monto: 0, anulable: false });
    await f.as("encargado").mutation(api.rechazar, { discountId: id });
    expect((await f.as("mozo").query(api.deSesion, { mesaId: mesa3 }))[0]).toMatchObject({ estado: "rechazado", monto: 0, anulable: false });
  });

  it("the waiter can not void a pending one", async () => {
    const { f, id } = await conPendiente();
    await rechazado(f, () => f.as("mozo").mutation(api.anular, { discountId: id }), "INVALID_TRANSITION");
  });
});

describe("S10: approving and rejecting", () => {
  it("lists the pending ones with what they would take, and only those", async () => {
    const { f, mesa3, id } = await conPendiente({ motivo: "Cumple del dueño" });
    await f.as("encargado").mutation(api.aplicar, base(mesa3, f.users.dueno, { valor: 5 }));
    const lista = await f.as("encargado").query(api.pendientes, {});
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({
      _id: id,
      mesaNumero: 3,
      alcance: "sesion",
      itemNombre: null,
      tipo: "porcentaje",
      valor: 20,
      monto: 60000,
      motivo: "Cumple del dueño",
      aplicadoPor: { _id: f.users.mozo },
      autorizadoPor: { _id: f.users.encargado },
      aprobable: true,
      conflicto: null,
    });
    expect(typeof lista[0].creadoEn).toBe("number");
  });

  it("approve: aplicado, counts in the totals, audited, no second owner aviso", async () => {
    const { f, mesa3, id } = await conPendiente();
    await suscribir(f);
    await f.as("encargado").mutation(api.aprobar, { discountId: id });
    expect(await descuentosDe(f)).toMatchObject([{ _id: id, estado: "aplicado" }]);
    const b = await cuenta(f, mesa3);
    expect(b).toMatchObject({ descuentos: 60000, saldo: 240000 });
    identidad(b);
    expect(await auditDe(f, "discounts.approve")).toMatchObject([{ entidad: "discounts", entidadId: id, antes: { estado: "pendiente_aprobacion" }, despues: { estado: "aplicado" } }]);
    expect((await entregas(f)).filter((r) => r.clave.startsWith("descuento.aplicado"))).toEqual([]);
    expect(await f.as("encargado").query(api.pendientes, {})).toEqual([]);
    // Once approved it is an ordinary applied discount: the waiter can void it.
    await f.as("mozo").mutation(api.anular, { discountId: id });
  });

  it("double approve, approve after reject, reject after approve: INVALID_TRANSITION, nothing changes", async () => {
    const { f, id } = await conPendiente();
    await f.as("encargado").mutation(api.aprobar, { discountId: id });
    await rechazado(f, () => f.as("encargado").mutation(api.aprobar, { discountId: id }), "INVALID_TRANSITION");
    await rechazado(f, () => f.as("encargado").mutation(api.rechazar, { discountId: id }), "INVALID_TRANSITION");
    const otro = await conPendiente();
    await otro.f.as("dueno").mutation(api.rechazar, { discountId: otro.id });
    await rechazado(otro.f, () => otro.f.as("dueno").mutation(api.aprobar, { discountId: otro.id }), "INVALID_TRANSITION");
    await rechazado(otro.f, () => otro.f.as("dueno").mutation(api.rechazar, { discountId: otro.id }), "INVALID_TRANSITION");
  });

  it("approve after the item was paid: CONFLICT and nothing changes", async () => {
    const { f, orderId, id } = await conPendiente();
    await pagarPedido(f, orderId, 300000);
    await rechazado(f, () => f.as("encargado").mutation(api.aprobar, { discountId: id }), "CONFLICT", MSG_LIM.pagado);
    expect((await descuentosDe(f))[0].estado).toBe("pendiente_aprobacion");
    expect((await f.as("encargado").query(api.pendientes, {}))[0]).toMatchObject({ aprobable: false, conflicto: MSG_LIM.pagado });
  });

  it("approve when the amount no longer fits what is left: CONFLICT and nothing changes", async () => {
    const { f, c, mesa3 } = await salon();
    const o = await enviar(f, mesa3, [flan(c)]);
    const [item] = await itemsDe(f, o);
    await limitar(f);
    const args = { alcance: "item", itemId: item._id, tipo: "monto", valor: 200000 };
    const { id } = await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno, args));
    await f.as("encargado").mutation(api.aplicar, base(mesa3, f.users.dueno, args));
    await rechazado(f, () => f.as("encargado").mutation(api.aprobar, { discountId: id }), "CONFLICT", MSG_LIM.excede);
  });

  it("approve with the item voided or the table closed: CONFLICT", async () => {
    const a = await conPendiente();
    const [item] = await itemsDe(a.f, a.orderId);
    await a.f.as("encargado").mutation(api.anularItem, { itemId: item._id, motivo: "error" });
    await rechazado(a.f, () => a.f.as("encargado").mutation(api.aprobar, { discountId: a.id }), "CONFLICT", MSG_LIM.nadaPendiente);
    const b = await conPendiente();
    await b.f.as("encargado").mutation(api.cerrar, { sessionId: b.sessionId, motivo: "cierre" });
    await rechazado(b.f, () => b.f.as("encargado").mutation(api.aprobar, { discountId: b.id }), "CONFLICT", MSG_LIM.sinSesion);
  });

  it("reject: rechazado, audited with the motivo, totals unchanged, no aviso; the motivo is optional", async () => {
    const { f, mesa3, id } = await conPendiente();
    await suscribir(f);
    const antes = (await entregas(f)).length;
    await f.as("dueno").mutation(api.rechazar, { discountId: id, motivo: "  Demasiado  " });
    expect(await descuentosDe(f)).toMatchObject([{ _id: id, estado: "rechazado" }]);
    expect(await cuenta(f, mesa3)).toMatchObject({ descuentos: 0, saldo: 300000 });
    expect(await auditDe(f, "discounts.reject")).toMatchObject([{ entidadId: id, motivo: "Demasiado", antes: { estado: "pendiente_aprobacion" }, despues: { estado: "rechazado" } }]);
    expect((await entregas(f)).length).toBe(antes);
    const o = await conPendiente();
    await o.f.as("dueno").mutation(api.rechazar, { discountId: o.id });
    expect((await descuentosDe(o.f))[0].estado).toBe("rechazado");
    expect(await auditDe(o.f, "discounts.reject")).toHaveLength(1);
  });

  it("an unknown discount is NOT_FOUND", async () => {
    const { f, id } = await conPendiente();
    await f.t.run((ctx) => ctx.db.delete(id));
    await rechazado(f, () => f.as("encargado").mutation(api.aprobar, { discountId: id }), "NOT_FOUND");
    await rechazado(f, () => f.as("encargado").mutation(api.rechazar, { discountId: id }), "NOT_FOUND");
  });

  it("without discounts.approve: can not list, approve or reject", async () => {
    const { f, id } = await conPendiente();
    for (const quien of ["mozo", "cocina"] as const) {
      await expectError(f.as(quien).query(api.pendientes, {}), "FORBIDDEN", MSG.noPermission);
      await rechazado(f, () => f.as(quien).mutation(api.aprobar, { discountId: id }), "FORBIDDEN", MSG.noPermission);
      await rechazado(f, () => f.as(quien).mutation(api.rechazar, { discountId: id }), "FORBIDDEN", MSG.noPermission);
    }
    expect((await descuentosDe(f))[0].estado).toBe("pendiente_aprobacion");
    expect(await auditDe(f, "discounts.approve")).toEqual([]);
  });
});

describe("S10: limits configuration", () => {
  it("reads the defaults (off, no limits) listing every role, and the saved values", async () => {
    const { f } = await salon();
    const vacio = await f.as("dueno").query(api.limites, {});
    expect(vacio.activo).toBe(false);
    expect(vacio.roles.map((r) => r.rol).sort()).toEqual(["cocina", "dueno", "encargado", "mozo"]);
    expect(vacio.roles.every((r) => r.porcentajeMax === null && r.montoMax === null)).toBe(true);
    await limitar(f);
    const leido = await f.as("dueno").query(api.limites, {});
    expect(leido.activo).toBe(true);
    expect(leido.roles.find((r) => r.rol === "mozo")).toMatchObject({ nombre: "Mozo", porcentajeMax: 10, montoMax: 100000 });
    expect(leido.roles.find((r) => r.rol === "cocina")).toMatchObject({ porcentajeMax: null, montoMax: null });
  });

  it("saving replaces the limits, keeps the other settings and is audited", async () => {
    const { f } = await salon();
    await f.t.run((ctx) => ctx.db.insert("configuracion", { zonaHoraria: "UTC", moneda: "USD", redondeoCentavos: 100, cierreDia: "02:00" }));
    await limitar(f);
    await f.as("dueno").mutation(api.guardarLimites, { activo: false, roles: [{ rol: "mozo", porcentajeMax: 100 }, { rol: "cocina" }] });
    const filas = await f.t.run((ctx) => ctx.db.query("configuracion").collect());
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({ zonaHoraria: "UTC", cierreDia: "02:00", limitesDescuento: { activo: false, roles: [{ rol: "mozo", porcentajeMax: 100 }] } });
    const leido = await f.as("dueno").query(api.limites, {});
    expect(leido.roles.find((r) => r.rol === "mozo")).toMatchObject({ porcentajeMax: 100, montoMax: null });
    const rows = await f.t.run(async (ctx) => (await ctx.db.query("auditLog").collect()).filter((r) => r.accion === "configuracion.discountLimits"));
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({ entidad: "configuracion", antes: { activo: true }, despues: { activo: false } });
  });

  it("creates the settings row with the defaults when there is none", async () => {
    const { f } = await salon();
    await limitar(f);
    const [row] = await f.t.run((ctx) => ctx.db.query("configuracion").collect());
    expect(row).toMatchObject({ zonaHoraria: "America/Argentina/Buenos_Aires", moneda: "ARS", limitesDescuento: { activo: true } });
  });

  it("rejects bad input and changes nothing", async () => {
    const { f } = await salon();
    await limitar(f);
    const guardar = (roles: unknown[], activo = true) => () => f.as("dueno").mutation(api.guardarLimites, { activo, roles });
    for (const p of [0, 0.5, 101, Number.NaN]) {
      await rechazado(f, guardar([{ rol: "mozo", porcentajeMax: p }]), "INVALID_INPUT", MSG_LIM.porcentaje);
    }
    for (const m of [0, -1, 10.5, 1e300]) {
      await rechazado(f, guardar([{ rol: "mozo", montoMax: m }]), "INVALID_INPUT", MSG_LIM.monto);
    }
    await rechazado(f, guardar([{ rol: "fantasma", porcentajeMax: 5 }]), "INVALID_INPUT", MSG_LIM.rol);
    await rechazado(f, guardar([{ rol: "mozo", porcentajeMax: 5 }, { rol: "mozo", montoMax: 5 }]), "INVALID_INPUT", MSG_LIM.repetido);
    const row = await f.t.run((ctx) => ctx.db.query("configuracion").first());
    expect(row?.limitesDescuento).toEqual({ activo: true, roles: [{ rol: "mozo", porcentajeMax: 10, montoMax: 100000 }] });
  });

  it("needs settings.manage, for reading and saving", async () => {
    const { f } = await salon();
    for (const quien of ["encargado", "mozo", "cocina"] as const) {
      await expectError(f.as(quien).query(api.limites, {}), "FORBIDDEN", MSG.noPermission);
      await rechazado(f, () => f.as(quien).mutation(api.guardarLimites, { activo: true, roles: [] }), "FORBIDDEN", MSG.noPermission);
    }
    expect((await estado(f)).auditLog.filter((r) => r.accion === "configuracion.discountLimits")).toEqual([]);
  });
});
