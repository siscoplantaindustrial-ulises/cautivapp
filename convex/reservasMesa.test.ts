// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "./_generated/dataModel";
import { MSG, expectRejectedUnchanged, type Fixture } from "./_test/access.fixture";
import { agua, api as d, base, clave, cuenta, enviar, flan, identidad, itemsDe, milanesa, salon } from "./_test/descuentos.helper";
import { AHORA, RESERVA, ar, configurar, panel, todas } from "./_test/reservas.helper";

/** reservas T5 (S6 S10): link a reservation to a table session and the anfitrión benefit (descuentos R6). */

type Args = Record<string, unknown>;
const mut = <R = unknown>(name: string) => makeFunctionReference<"mutation", Args, R>(name);
const qry = <R = unknown>(name: string) => makeFunctionReference<"query", Args, R>(name);

type Candidata = { id: Id<"reservations">; hora: string; nombre: string; personas: number; telefono?: string };
type VistaAnfitrion = {
  reserva: { nombre: string; personas: number; hora: string } | null;
  aplicado: boolean;
  items: { itemId: Id<"orderItems">; nombre: string; cantidad: number; neto: number; elegible: boolean }[];
};
const api = {
  ...d,
  delDia: qry<Candidata[]>("reservasMesa:delDia"),
  asociar: mut("reservasMesa:asociar"),
  desasociar: mut("reservasMesa:desasociar"),
  anfitrion: qry<VistaAnfitrion>("descuentos:anfitrion"),
  aplicarAnfitrion: mut<{ ids: Id<"discounts">[] }>("descuentos:aplicarAnfitrion"),
  mesas: qry<{ _id: Id<"tables">; sesion: { reserva?: { nombre: string; personas: number; hora: string; puedeQuitar: boolean } } | null }[]>("salon:mesas"),
  solicitar: mut<{ ok: true; token: string }>("mesas:solicitar"),
  aceptar: mut("mesas:aceptar"),
  pedirPago: mut<{ ok: boolean }>("pagosMesa:pedirPago"),
  cobrarManual: mut("pagosMesa:cobrarManual"),
};

const MSG_RES = {
  yaAsociada: "Esa reserva ya está asociada a una mesa.",
  otroDia: "Esa reserva no es de hoy.",
  noConfirmada: "Solo se puede asociar una reserva confirmada.",
  mesaConReserva: "La mesa ya tiene una reserva asociada.",
  sinSesion: "La mesa no está abierta.",
  cerrada: "La mesa ya está cerrada.",
  quitarAnfitrion: "No se puede quitar la reserva: ya se aplicó el beneficio del anfitrión.",
};
const MSG_ANF = {
  sinReserva: "La mesa no tiene una reserva asociada.",
  presentes: "El beneficio del anfitrión necesita 5 o más presentes.",
  yaAplicado: "El beneficio del anfitrión ya se aplicó en esta mesa.",
  sinItems: "Marcá al menos un ítem del anfitrión.",
  pagado: "Ese ítem ya está pagado: no se le puede aplicar un descuento.",
  nada: "No hay nada pendiente de pago para descontar.",
  enCurso: "La mesa tiene un pago en curso: esperá a que se resuelva antes de modificar descuentos.",
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AHORA);
});
afterEach(() => vi.useRealTimers());

async function escena() {
  const s = await salon();
  await configurar(s.f);
  return s;
}
const reserva = async (f: Fixture, over: Args = {}) => (await f.as("encargado").mutation(panel.crear, { ...RESERVA, ...over })).id as Id<"reservations">;
const sesionDe = (f: Fixture, id: Id<"tableSessions">) => f.t.run((ctx) => ctx.db.get(id));
const reservaDe = (f: Fixture, id: Id<"reservations">) => f.t.run((ctx) => ctx.db.get(id));
const auditoria = (f: Fixture, accion: string) => f.t.run(async (ctx) => (await ctx.db.query("auditLog").collect()).filter((r) => r.accion === accion));
const asociar = (f: Fixture, sessionId: Id<"tableSessions">, reservationId: Id<"reservations">, who: "mozo" | "encargado" | "cocina" = "mozo") =>
  f.as(who).mutation(api.asociar, { sessionId, reservationId });

describe("S6: elegir la reserva del día", () => {
  it("lista las confirmadas de hoy sin mesa, solo hora, nombre y personas; el teléfono solo con reservations.manage", async () => {
    const { f } = await escena();
    const ana = await reserva(f, { hora: "21:30", personas: 6 });
    await reserva(f, { nombre: "Beto Gómez", telefono: "11 4444-0001", personas: 2 });
    await reserva(f, { fecha: "2026-11-20", nombre: "Mañana Gómez" });
    const cancelada = await reserva(f, { nombre: "Cande Cancelada", telefono: "11 4444-0002" });
    await f.as("encargado").mutation(panel.cancelar, { reservationId: cancelada });
    const lista = await f.as("mozo").query(api.delDia, {});
    expect(lista).toEqual([
      { id: expect.any(String), hora: "20:00", nombre: "Beto Gómez", personas: 2 },
      { id: ana, hora: "21:30", nombre: "Ana Pérez", personas: 6 },
    ]);
    expect(JSON.stringify(lista)).not.toContain("telefono");
    expect(JSON.stringify(lista)).not.toContain("token");
    const conTelefono = await f.as("encargado").query(api.delDia, {});
    expect(conTelefono.map((r) => r.telefono)).toEqual(["+541144440001", "+541155551234"]);
    await expectRejectedUnchanged(f, () => f.as("cocina").query(api.delDia, {}), "FORBIDDEN", MSG.noPermission);
  });
});

describe("S6: asociar al abrir la mesa", () => {
  it("abrir con reservaId guarda el vínculo y la reserva pasa a finalizada con la hora de llegada", async () => {
    const { f, mesa5 } = await escena();
    const id = await reserva(f);
    const { sessionId } = await f.as("mozo").mutation(d.abrir, { mesaId: mesa5, comensales: 6, reservaId: id });
    expect(await sesionDe(f, sessionId)).toMatchObject({ estado: "abierta", comensales: 6, reservaId: id });
    expect(await reservaDe(f, id)).toMatchObject({ estado: "finalizada", llegadaEn: expect.any(Number) });
    expect(await f.as("mozo").query(api.delDia, {})).toEqual([]);
    const [vinculo] = await auditoria(f, "tables.linkReservation");
    expect(vinculo).toMatchObject({ entidad: "tableSessions", entidadId: sessionId, userId: f.users.mozo });
    expect(await auditoria(f, "reservations.arrive")).toHaveLength(1);
  });

  it("abrir sin reservaId sigue igual: sin vínculo y la reserva no se toca", async () => {
    const { f, mesa5 } = await escena();
    const id = await reserva(f);
    const { sessionId } = await f.as("mozo").mutation(d.abrir, { mesaId: mesa5, comensales: 2 });
    expect((await sesionDe(f, sessionId))!.reservaId).toBeUndefined();
    expect((await reservaDe(f, id))!.estado).toBe("confirmada");
    expect(await auditoria(f, "tables.linkReservation")).toEqual([]);
  });

  it("una reserva que no se puede asociar rechaza la apertura y no deja mesa abierta", async () => {
    const { f, mesa5 } = await escena();
    const otroDia = await reserva(f, { fecha: "2026-11-20" });
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(d.abrir, { mesaId: mesa5, comensales: 4, reservaId: otroDia }), "CONFLICT", MSG_RES.otroDia);
    expect((await f.t.run((ctx) => ctx.db.query("tableSessions").collect())).length).toBe(1);
  });
});

describe("S6: asociar a una mesa ya abierta (llegaron antes de la reserva)", () => {
  it("vincula, finaliza la reserva y audita; el mozo ve la reserva en la mesa", async () => {
    const { f, mesa3, sessionId } = await escena();
    const id = await reserva(f, { personas: 6 });
    await asociar(f, sessionId, id);
    expect(await sesionDe(f, sessionId)).toMatchObject({ reservaId: id });
    expect(await reservaDe(f, id)).toMatchObject({ estado: "finalizada" });
    const mesa = (await f.as("mozo").query(api.mesas, {})).find((m) => m._id === mesa3)!;
    expect(mesa.sesion!.reserva).toEqual({ nombre: "Ana Pérez", personas: 6, hora: "20:00", puedeQuitar: true });
    expect(JSON.stringify(mesa)).not.toContain("1155551234");
    expect(await auditoria(f, "tables.linkReservation")).toHaveLength(1);
  });

  it("el encargado también puede; un rol sin tables.open no", async () => {
    const { f, sessionId } = await escena();
    const id = await reserva(f);
    await expectRejectedUnchanged(f, () => asociar(f, sessionId, id, "cocina"), "FORBIDDEN", MSG.noPermission);
    await asociar(f, sessionId, id, "encargado");
    expect((await sesionDe(f, sessionId))!.reservaId).toBe(id);
  });

  it("rechaza (sin cambios): otro día, ya asociada, cancelada, no presentada, mesa con reserva, mesa cerrada", async () => {
    const { f, mesa5, sessionId } = await escena();
    const otroDia = await reserva(f, { fecha: "2026-11-20" });
    await expectRejectedUnchanged(f, () => asociar(f, sessionId, otroDia), "CONFLICT", MSG_RES.otroDia);

    const cancelada = await reserva(f, { telefono: "11 4444-0002" });
    await f.as("encargado").mutation(panel.cancelar, { reservationId: cancelada });
    await expectRejectedUnchanged(f, () => asociar(f, sessionId, cancelada), "INVALID_TRANSITION", MSG_RES.noConfirmada);

    const ausente = await reserva(f, { telefono: "11 4444-0003" });
    vi.setSystemTime(ar("2026-11-19T20:05"));
    await f.as("encargado").mutation(panel.marcarNoPresentada, { reservationId: ausente });
    await expectRejectedUnchanged(f, () => asociar(f, sessionId, ausente), "INVALID_TRANSITION", MSG_RES.noConfirmada);
    vi.setSystemTime(AHORA);

    const buena = await reserva(f, { hora: "21:30", telefono: "11 4444-0004" });
    await asociar(f, sessionId, buena);
    const { sessionId: otra } = await f.as("mozo").mutation(d.abrir, { mesaId: mesa5, comensales: 2 });
    await expectRejectedUnchanged(f, () => asociar(f, otra, buena), "CONFLICT", MSG_RES.yaAsociada);
    const segunda = await reserva(f, { hora: "22:00", telefono: "11 4444-0005" });
    await expectRejectedUnchanged(f, () => asociar(f, sessionId, segunda), "CONFLICT", MSG_RES.mesaConReserva);

    await f.as("mozo").mutation(d.cerrar, { sessionId: otra, motivo: "Se fueron" });
    await expectRejectedUnchanged(f, () => asociar(f, otra, segunda), "INVALID_TRANSITION", MSG_RES.cerrada);
    expect((await reservaDe(f, segunda))!.estado).toBe("confirmada");
  });

  it("una reserva inexistente es NOT_FOUND", async () => {
    const { f, sessionId } = await escena();
    const id = await reserva(f);
    await f.t.run((ctx) => ctx.db.delete(id));
    await expectRejectedUnchanged(f, () => asociar(f, sessionId, id), "NOT_FOUND");
  });

});

describe("S7 S6: no presentada automática y el vínculo (relojes completos para que corra el programado)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(AHORA);
  });

  it("el no presentado automático no toca una reserva ya asociada", async () => {
    const { f, sessionId } = await escena();
    const id = await reserva(f);
    await asociar(f, sessionId, id);
    await f.t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(vi.getMockedSystemTime()?.getTime()).toBe(ar("2026-11-19T20:15"));
    expect(await reservaDe(f, id)).toMatchObject({ estado: "finalizada" });
    expect((await sesionDe(f, sessionId))!.reservaId).toBe(id);
  });

  it("quitado el vínculo, la reserva vuelve a vencer como no presentada si el cliente no llega", async () => {
    const { f, sessionId } = await escena();
    const id = await reserva(f);
    await asociar(f, sessionId, id);
    await f.as("mozo").mutation(api.desasociar, { sessionId });
    await f.t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(vi.getMockedSystemTime()?.getTime()).toBe(ar("2026-11-19T20:15"));
    expect(await reservaDe(f, id)).toMatchObject({ estado: "no_presentada" });
  });
});

describe("S6: quitar el vínculo", () => {
  it("mientras no haya beneficio de anfitrión: la reserva vuelve a confirmada y se puede elegir otra vez", async () => {
    const { f, sessionId } = await escena();
    const id = await reserva(f);
    await asociar(f, sessionId, id);
    await f.as("mozo").mutation(api.desasociar, { sessionId });
    expect((await sesionDe(f, sessionId))!.reservaId).toBeUndefined();
    expect(await reservaDe(f, id)).toMatchObject({ estado: "confirmada" });
    expect((await reservaDe(f, id))!.llegadaEn).toBeUndefined();
    expect(await auditoria(f, "tables.unlinkReservation")).toHaveLength(1);
    await asociar(f, sessionId, id);
    expect((await sesionDe(f, sessionId))!.reservaId).toBe(id);
  });

  it("sin reserva asociada, o sin tables.open, se rechaza sin cambios", async () => {
    const { f, sessionId } = await escena();
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(api.desasociar, { sessionId }), "CONFLICT", MSG_ANF.sinReserva);
    const id = await reserva(f);
    await asociar(f, sessionId, id);
    await expectRejectedUnchanged(f, () => f.as("cocina").mutation(api.desasociar, { sessionId }), "FORBIDDEN", MSG.noPermission);
  });

  it("con el beneficio del anfitrión aplicado no se puede quitar; si se anula, sí", async () => {
    const { f, c, mesa3, sessionId } = await escena();
    const id = await reserva(f, { personas: 6 });
    await asociar(f, sessionId, id);
    const orden = await enviar(f, mesa3, [flan(c)]);
    const [item] = await itemsDe(f, orden);
    const { ids } = await f.as("mozo").mutation(api.aplicarAnfitrion, { mesaId: mesa3, clave: clave(), presentes: 6, itemIds: [item._id] });
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(api.desasociar, { sessionId }), "CONFLICT", MSG_RES.quitarAnfitrion);
    expect(await f.as("mozo").query(api.mesas, {})).toMatchObject([{ sesion: { reserva: { puedeQuitar: false } } }, expect.anything()]);
    await f.as("mozo").mutation(api.anular, { discountId: ids[0] });
    await f.as("mozo").mutation(api.desasociar, { sessionId });
    expect((await sesionDe(f, sessionId))!.reservaId).toBeUndefined();
  });
});

describe("S10 R6: beneficio del anfitrión", () => {
  /** Mesa 3 con reserva de 6 y tres ítems: flan 3.000, agua 1.500 y 2 milanesas 18.000. */
  async function conReserva() {
    const s = await escena();
    const id = await reserva(s.f, { personas: 6 });
    await asociar(s.f, s.sessionId, id);
    const o1 = await enviar(s.f, s.mesa3, [flan(s.c), agua(s.c)]);
    const o2 = await enviar(s.f, s.mesa3, [milanesa(s.c)]);
    const [flanItem, aguaItem] = await itemsDe(s.f, o1);
    const [milaItem] = await itemsDe(s.f, o2);
    return { ...s, reservaId: id, flanItem: flanItem._id, aguaItem: aguaItem._id, milaItem: milaItem._id };
  }
  type E = Awaited<ReturnType<typeof conReserva>>;
  const anfitrion = (e: E, over: Args = {}) =>
    e.f.as("mozo").mutation(api.aplicarAnfitrion, { mesaId: e.mesa3, clave: clave(), presentes: 6, itemIds: [e.flanItem], ...over });

  it("4 presentes → rechazado; 5 → aplicado; segundo intento → rechazado", async () => {
    const e = await conReserva();
    await expectRejectedUnchanged(e.f, () => anfitrion(e, { presentes: 4 }), "INVALID_INPUT", MSG_ANF.presentes);
    const { ids } = await anfitrion(e, { presentes: 5 });
    expect(ids).toHaveLength(1);
    await expectRejectedUnchanged(e.f, () => anfitrion(e, { itemIds: [e.aguaItem] }), "CONFLICT", MSG_ANF.yaAplicado);
  });

  it("presentes no entero, cero o negativo se rechazan", async () => {
    const e = await conReserva();
    for (const presentes of [0, -3, 5.5, Number.NaN]) {
      await expectRejectedUnchanged(e.f, () => anfitrion(e, { presentes }), "INVALID_INPUT", MSG_ANF.presentes);
    }
  });

  it("sin reserva asociada → rechazado", async () => {
    const { f, c, mesa3 } = await escena();
    const orden = await enviar(f, mesa3, [flan(c)]);
    const [item] = await itemsDe(f, orden);
    await expectRejectedUnchanged(
      f,
      () => f.as("mozo").mutation(api.aplicarAnfitrion, { mesaId: mesa3, clave: clave(), presentes: 8, itemIds: [item._id] }),
      "CONFLICT",
      MSG_ANF.sinReserva,
    );
  });

  it("los ítems marcados quedan en 0 con origen anfitrion, 100 %, sin aprobación ni tope; la cuenta cierra exacta", async () => {
    const e = await conReserva();
    // The per-role limit is on and tiny: the anfitrión benefit ignores it.
    await e.f.as("dueno").mutation(d.guardarLimites, { activo: true, roles: [{ rol: "mozo", porcentajeMax: 1, montoMax: 1 }] });
    const antes = await cuenta(e.f, e.mesa3);
    const { ids } = await anfitrion(e, { itemIds: [e.flanItem, e.milaItem] });
    expect(ids).toHaveLength(2);
    const filas = await e.f.t.run((ctx) => ctx.db.query("discounts").collect());
    expect(filas).toHaveLength(2);
    for (const fila of filas) {
      expect(fila).toMatchObject({
        origen: "anfitrion",
        alcance: "item",
        tipo: "porcentaje",
        valor: 100,
        estado: "aplicado",
        aplicadoPor: e.f.users.mozo,
        sessionId: e.sessionId,
      });
      expect(fila.motivo).toContain("Ana Pérez");
      expect(fila.motivo).toContain("6");
    }
    expect(filas.map((x) => x.orderItemId).sort()).toEqual([e.flanItem, e.milaItem].sort());
    const b = await cuenta(e.f, e.mesa3);
    expect(antes.consumo).toBe(2250000);
    expect(b).toMatchObject({ consumo: 2250000, descuentos: 300000 + 1800000, saldo: 150000, pagado: 0, enProceso: 0 });
    expect(b.items.map((i) => i.descuento)).toEqual([300000, 0, 1800000]);
    identidad(b);
    // The diner's bill is the same number.
    const qr = await e.f.t.run(async (ctx) => (await ctx.db.get(e.mesa3))!.qrId);
    const { token } = await e.f.t.mutation(api.solicitar, { qrId: qr, dispositivo: "dispositivo-a-0001" });
    const acceso = await e.f.t.run(async (ctx) => (await ctx.db.query("tableAccesses").collect())[0]);
    await e.f.as("mozo").mutation(api.aceptar, { accesoId: acceso._id });
    const comensal = await e.f.t.query(api.cuentaComensal, { qrId: qr, token });
    expect(comensal).toMatchObject({ consumo: 2250000, descuentos: 2100000, saldo: 150000 });
    // Audit: one row per discount, with the motivo, and the catalog action.
    const filasAudit = await auditoria(e.f, "discounts.host");
    expect(filasAudit).toHaveLength(2);
    expect(filasAudit[0]).toMatchObject({ entidad: "discounts", userId: e.f.users.mozo });
  });

  it("un reintento con la misma clave devuelve lo mismo y no duplica", async () => {
    const e = await conReserva();
    const k = clave();
    const a = await anfitrion(e, { clave: k, itemIds: [e.flanItem, e.aguaItem] });
    const b = await anfitrion(e, { clave: k, itemIds: [e.flanItem, e.aguaItem] });
    expect(b.ids).toEqual(a.ids);
    expect(await e.f.t.run((ctx) => ctx.db.query("discounts").collect())).toHaveLength(2);
  });

  it("rechaza sin cambios: sin ítems, ítem ajeno, ya pagado, ya bonificado, anulado, sin permiso", async () => {
    const e = await conReserva();
    await expectRejectedUnchanged(e.f, () => anfitrion(e, { itemIds: [] }), "INVALID_INPUT", MSG_ANF.sinItems);
    await expectRejectedUnchanged(e.f, () => e.f.as("cocina").mutation(api.aplicarAnfitrion, { mesaId: e.mesa3, clave: clave(), presentes: 6, itemIds: [e.flanItem] }), "FORBIDDEN", MSG.noPermission);

    // An item of another table.
    const { sessionId: otra } = await e.f.as("mozo").mutation(d.abrir, { mesaId: e.mesa5, comensales: 2 });
    expect(otra).toBeTruthy();
    const ajeno = (await itemsDe(e.f, await enviar(e.f, e.mesa5, [flan(e.c)])))[0];
    await expectRejectedUnchanged(e.f, () => anfitrion(e, { itemIds: [ajeno._id] }), "NOT_FOUND");

    // Already fully discounted by a manual 100 %.
    await e.f.as("mozo").mutation(api.aplicar, base(e.mesa3, e.f.users.dueno, { alcance: "item", itemId: e.aguaItem, tipo: "porcentaje", valor: 100 }));
    await expectRejectedUnchanged(e.f, () => anfitrion(e, { itemIds: [e.flanItem, e.aguaItem] }), "CONFLICT", MSG_ANF.nada);

    // Voided item.
    await e.f.as("encargado").mutation(api.anularItem, { itemId: e.milaItem, motivo: "Error de carga" });
    await expectRejectedUnchanged(e.f, () => anfitrion(e, { itemIds: [e.milaItem] }), "CONFLICT", "Ese ítem está anulado.");
  });

  it("rechaza un ítem ya pagado", async () => {
    const e = await conReserva();
    const pedido = (await e.f.t.run((ctx) => ctx.db.get(e.flanItem)))!.orderId;
    await e.f.t.run((ctx) =>
      ctx.db.insert("payments", {
        orderId: pedido,
        monto: 450000,
        moneda: "ARS",
        medio: "efectivo",
        estado: "approved",
        idempotencyKey: "k-pagado",
        registradoPor: e.f.users.mozo,
        creadoEn: 1,
        actualizadoEn: 1,
      }),
    );
    await expectRejectedUnchanged(e.f, () => anfitrion(e, { itemIds: [e.flanItem] }), "CONFLICT", MSG_ANF.pagado);
  });

  it("rechaza con un pago en curso en la mesa (hold)", async () => {
    const e = await conReserva();
    const qr = await e.f.t.run(async (ctx) => (await ctx.db.get(e.mesa3))!.qrId);
    const { token } = await e.f.t.mutation(api.solicitar, { qrId: qr, dispositivo: "dispositivo-a-0001" });
    const acceso = await e.f.t.run(async (ctx) => (await ctx.db.query("tableAccesses").collect())[0]);
    await e.f.as("mozo").mutation(api.aceptar, { accesoId: acceso._id });
    const r = await e.f.t.mutation(api.pedirPago, { qrId: qr, token, clave: clave(), medio: "efectivo", forma: "items", seleccion: [{ itemId: e.aguaItem, numerador: 1, denominador: 1 }] });
    expect(r.ok).toBe(true);
    await expectRejectedUnchanged(e.f, () => anfitrion(e, { itemIds: [e.flanItem] }), "CONFLICT", MSG_ANF.enCurso);
  });

  it("el pago por ítems no deja elegir un ítem del anfitrión; el resto de la mesa sí", async () => {
    const e = await conReserva();
    await anfitrion(e, { itemIds: [e.flanItem] });
    await expectRejectedUnchanged(
      e.f,
      () =>
        e.f.as("mozo").mutation(api.cobrarManual, {
          mesaId: e.mesa3,
          medio: "efectivo",
          clave: clave(),
          forma: "items",
          seleccion: [{ itemId: e.flanItem, numerador: 1, denominador: 1 }],
        }),
      "INVALID_INPUT",
      "Ese ítem está bonificado: no se paga.",
    );
    const cobro = await e.f.as("mozo").mutation(api.cobrarManual, {
      mesaId: e.mesa3,
      medio: "efectivo",
      clave: clave(),
      forma: "items",
      seleccion: [{ itemId: e.aguaItem, numerador: 1, denominador: 1 }],
    });
    expect(cobro).toMatchObject({ monto: 150000 });
  });

  it("la vista del anfitrión lista el nombre de la reserva, los ítems elegibles y si ya se aplicó", async () => {
    const e = await conReserva();
    const antes = await e.f.as("mozo").query(api.anfitrion, { mesaId: e.mesa3 });
    expect(antes.reserva).toEqual({ nombre: "Ana Pérez", personas: 6, hora: "20:00" });
    expect(antes.aplicado).toBe(false);
    expect(antes.items.map((i) => [i.nombre, i.neto, i.elegible])).toEqual([
      ["Flan", 300000, true],
      ["Agua", 150000, true],
      ["Milanesa", 1800000, true],
    ]);
    await anfitrion(e, { itemIds: [e.flanItem] });
    const despues = await e.f.as("mozo").query(api.anfitrion, { mesaId: e.mesa3 });
    expect(despues.aplicado).toBe(true);
    expect(despues.items.find((i) => i.itemId === e.flanItem)).toMatchObject({ neto: 0, elegible: false });
    await expectRejectedUnchanged(e.f, () => e.f.as("cocina").query(api.anfitrion, { mesaId: e.mesa3 }), "FORBIDDEN", MSG.noPermission);
  });

  it("un % de toda la cuenta cargado después se calcula solo sobre lo que queda (S12) y no toca al anfitrión", async () => {
    const e = await conReserva();
    await anfitrion(e, { itemIds: [e.milaItem] });
    await e.f.as("mozo").mutation(api.aplicar, base(e.mesa3, e.f.users.dueno, { tipo: "porcentaje", valor: 10 }));
    const b = await cuenta(e.f, e.mesa3);
    expect(b.items.map((i) => i.descuento)).toEqual([30000, 15000, 1800000]);
    expect(b.descuentos).toBe(1845000);
    expect(b.descuentos).toBeLessThanOrEqual(b.consumo);
    identidad(b);
  });
});

describe("PRESERVE: lo existente no cambia", () => {
  it("un descuento manual sigue con origen manual y la mesa abre igual sin reserva", async () => {
    const { f, c, mesa3 } = await escena();
    await enviar(f, mesa3, [flan(c)]);
    await f.as("mozo").mutation(api.aplicar, base(mesa3, f.users.dueno));
    expect((await f.t.run((ctx) => ctx.db.query("discounts").collect()))[0]).toMatchObject({ origen: "manual" });
    expect((await todas(f)).length).toBe(0);
  });
});
