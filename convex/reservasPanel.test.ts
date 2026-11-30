// @vitest-environment edge-runtime
import type { Id } from "./_generated/dataModel";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_CONFIGURACION } from "./_lib/configuracion";
import { MENSAJES_RESERVA } from "./_lib/reservas";
import { MSG, expectRejectedUnchanged, setup, type Fixture } from "./_test/access.fixture";
import { AHORA, CONFIG, RESERVA, ar, configurar, panel, reservas, todas } from "./_test/reservas.helper";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AHORA);
});
afterEach(() => vi.useRealTimers());

async function listo() {
  const f = await setup();
  await configurar(f);
  return f;
}
const staffCrea = (f: Fixture, over: Record<string, unknown> = {}) => f.as("encargado").mutation(panel.crear, { ...RESERVA, ...over });
const auditoria = (f: Fixture) => f.t.run((ctx) => ctx.db.query("auditLog").collect());

describe("S6: permisos", () => {
  it("sin reservations.manage todo el panel se rechaza y no cambia nada", async () => {
    const f = await listo();
    const { token } = await f.t.mutation(reservas.crear, RESERVA);
    const [r] = await todas(f);
    const llamadas: Array<() => Promise<unknown>> = [
      () => f.as("cocina").query(panel.agenda, { fecha: "2026-11-19" }),
      () => f.as("cocina").mutation(panel.crear, RESERVA),
      () => f.as("cocina").mutation(panel.marcarLlegada, { reservationId: r._id }),
      () => f.as("cocina").mutation(panel.cancelar, { reservationId: r._id }),
      () => f.as("cocina").mutation(panel.marcarNoPresentada, { reservationId: r._id }),
      () => f.as("cocina").query(panel.configuracion, {}),
      () => f.as("cocina").mutation(panel.guardarConfiguracion, CONFIG),
    ];
    for (const llamada of llamadas) await expectRejectedUnchanged(f, llamada, "FORBIDDEN", MSG.noPermission);
    await expectRejectedUnchanged(f, () => f.t.query(panel.agenda, { fecha: "2026-11-19" }), "UNAUTHENTICATED");
    expect((await todas(f))[0].token).toBe(token);
  });
});

describe("agenda", () => {
  it("muestra la ventana, las mesas ocupadas / total de la noche, las mesas de cada reserva, y las reservas ordenadas por hora, con teléfono y sin token", async () => {
    const f = await listo();
    await f.t.mutation(reservas.crear, { ...RESERVA, hora: "21:30", personas: 6 });
    const cancelada = await f.t.mutation(reservas.crear, { ...RESERVA, hora: "20:00", nombre: "Cancelada Uno", telefono: "11 4444-0007", personas: 9 });
    await f.t.mutation(reservas.cancelar, { token: cancelada.token });
    await f.t.mutation(reservas.crear, { ...RESERVA, nombre: "Beto Gómez", telefono: "11 4444-0001", personas: 10 });
    const agenda = await f.as("encargado").query(panel.agenda, { fecha: "2026-11-19" });
    expect(agenda).toMatchObject({ fecha: "2026-11-19", desde: "20:00", hasta: "22:00", mesas: 15, mesasOcupadas: 8 }); // 3 + 5 (la cancelada no cuenta)
    expect(agenda.reservas.map((r: { hora: string; nombre: string }) => [r.hora, r.nombre])).toEqual([
      ["20:00", "Cancelada Uno"],
      ["20:00", "Beto Gómez"],
      ["21:30", "Ana Pérez"],
    ]);
    expect(agenda.reservas[1]).toMatchObject({ telefono: "+541144440001", estado: "confirmada", origen: "publico", personas: 10, mesas: 5, llegadaEn: null });
    expect(agenda.reservas.map((r: { mesas: number }) => r.mesas)).toEqual([5, 5, 3]);
    expect(agenda).not.toHaveProperty("cupo");
    expect(agenda).not.toHaveProperty("ocupadas");
    expect(JSON.stringify(agenda)).not.toContain("token");
    expect(await f.as("encargado").query(panel.agenda, { fecha: "2026-11-20" })).toMatchObject({ mesasOcupadas: 0, mesas: 15, reservas: [] });
  });
});

describe("S6 S5 R2: reserva telefónica del encargado", () => {
  it("se guarda confirmada con origen staff, quién la cargó y auditoría", async () => {
    const f = await listo();
    const vista = await staffCrea(f);
    expect(vista).toMatchObject({ estado: "confirmada", origen: "staff", personas: 4, telefono: "+541155551234" });
    const [r] = await todas(f);
    expect(r).toMatchObject({ origen: "staff", creadaPor: f.users.encargado, estado: "confirmada" });
    const log = await auditoria(f);
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ accion: "reservations.create", entidad: "reservations", entidadId: r._id, userId: f.users.encargado });
  });

  it("omite el límite por teléfono pero nunca el cupo", async () => {
    const f = await listo();
    for (const fecha of ["2026-11-19", "2026-11-20", "2026-11-21"]) await staffCrea(f, { fecha });
    expect(await todas(f)).toHaveLength(3);
    // el público con ese teléfono sigue bloqueado
    await expectRejectedUnchanged(f, () => f.t.mutation(reservas.crear, { ...RESERVA, fecha: "2026-11-22" }), "CONFLICT", MENSAJES_RESERVA.limite(2));
    await staffCrea(f, { personas: 26, hora: "21:15", telefono: "11 4444-0001" }); // 2 + 13 = 15 mesas
    const antes = await f.snapshot();
    const error = (await staffCrea(f, { personas: 1, hora: "20:30", telefono: "11 4444-0002" }).then(
      () => undefined,
      (e: unknown) => e,
    )) as { data: { code: string; message: string } };
    expect(error.data).toMatchObject({ code: "CONFLICT", message: MENSAJES_RESERVA.sinCupo });
    expect(await f.snapshot()).toEqual(antes);
  });

  it("valida igual que el público", async () => {
    const f = await listo();
    await expectRejectedUnchanged(f, () => staffCrea(f, { personas: 41 }), "INVALID_INPUT", MENSAJES_RESERVA.personas);
    await expectRejectedUnchanged(f, () => staffCrea(f, { telefono: "abc" }), "INVALID_INPUT", MENSAJES_RESERVA.telefono);
    const fuera = MENSAJES_RESERVA.fueraDeHorario("20:00", "22:00");
    await expectRejectedUnchanged(f, () => staffCrea(f, { hora: "19:59" }), "INVALID_INPUT", fuera);
    await expectRejectedUnchanged(f, () => staffCrea(f, { hora: "22:01" }), "INVALID_INPUT", fuera);
    await staffCrea(f, { hora: "21:37" });
    await staffCrea(f, { hora: "22:00", telefono: "11 4444-0003" });
  });
});

describe("S7 S8: llegada, cancelación y no presentada del panel", () => {
  async function una(f: Fixture) {
    await f.t.mutation(reservas.crear, RESERVA);
    return (await todas(f))[0]._id as Id<"reservations">;
  }

  it("marcar llegada: confirmada → finalizada, con hora y auditoría; también antes de la franja", async () => {
    const f = await listo();
    const id = await una(f);
    const vista = await f.as("encargado").mutation(panel.marcarLlegada, { reservationId: id });
    expect(vista).toMatchObject({ id, estado: "finalizada" });
    expect((await todas(f))[0].llegadaEn).toBeGreaterThanOrEqual(AHORA);
    expect((await todas(f))[0].llegadaEn).toBeLessThan(AHORA + 1000);
    expect((await todas(f))[0].estado).toBe("finalizada");
    expect((await auditoria(f)).map((a) => a.accion)).toEqual(["reservations.arrive"]);
  });

  it("cancelar libera el cupo y se audita", async () => {
    const f = await listo();
    await f.t.mutation(reservas.crear, { ...RESERVA, personas: 30 });
    const id = (await todas(f))[0]._id;
    await f.as("encargado").mutation(panel.cancelar, { reservationId: id });
    expect((await todas(f))[0].estado).toBe("cancelada");
    expect((await todas(f))[0].canceladaEn).toBeGreaterThanOrEqual(AHORA);
    expect((await f.t.query(reservas.disponibilidad, { fecha: "2026-11-19", personas: 30 })).entra).toBe(true);
    expect((await auditoria(f)).map((a) => a.accion)).toEqual(["reservations.cancel"]);
  });

  it("marcar no presentada: solo desde la hora elegida; libera el cupo", async () => {
    const f = await listo();
    const id = await una(f);
    await expectRejectedUnchanged(f, () => f.as("encargado").mutation(panel.marcarNoPresentada, { reservationId: id }), "CONFLICT", MENSAJES_RESERVA.noPresentadaAntes);
    vi.setSystemTime(ar("2026-11-19T19:59"));
    await expectRejectedUnchanged(f, () => f.as("encargado").mutation(panel.marcarNoPresentada, { reservationId: id }), "CONFLICT", MENSAJES_RESERVA.noPresentadaAntes);
    vi.setSystemTime(ar("2026-11-19T20:05"));
    await f.as("encargado").mutation(panel.marcarNoPresentada, { reservationId: id });
    expect((await todas(f))[0]).toMatchObject({ estado: "no_presentada", noPresentadaEn: ar("2026-11-19T20:05") });
    expect((await auditoria(f)).map((a) => a.accion)).toEqual(["reservations.noShow"]);
  });

  it("S8: las transiciones ilegales se rechazan sin cambiar nada", async () => {
    const f = await listo();
    const id = await una(f);
    await f.as("encargado").mutation(panel.marcarLlegada, { reservationId: id });
    for (const m of [panel.marcarLlegada, panel.cancelar, panel.marcarNoPresentada]) {
      await expectRejectedUnchanged(f, () => f.as("encargado").mutation(m, { reservationId: id }), "INVALID_TRANSITION", MENSAJES_RESERVA.transicion);
    }
    // cancelada → no vuelve
    const otra = await staffCrea(f, { telefono: "11 4444-0001" });
    await f.as("encargado").mutation(panel.cancelar, { reservationId: otra.id });
    for (const m of [panel.marcarLlegada, panel.cancelar, panel.marcarNoPresentada]) {
      await expectRejectedUnchanged(f, () => f.as("encargado").mutation(m, { reservationId: otra.id }), "INVALID_TRANSITION", MENSAJES_RESERVA.transicion);
    }
    // el público tampoco cancela una finalizada
    const { token } = await f.t.mutation(reservas.crear, { ...RESERVA, telefono: "11 4444-0002" });
    const [, , tercera] = await todas(f);
    await f.as("encargado").mutation(panel.marcarLlegada, { reservationId: tercera._id });
    await expectRejectedUnchanged(f, () => f.t.mutation(reservas.cancelar, { token }), "INVALID_TRANSITION", MENSAJES_RESERVA.noCancelable);
  });

  it("una reserva inexistente es NOT_FOUND", async () => {
    const f = await listo();
    const id = await una(f);
    await f.as("encargado").mutation(panel.cancelar, { reservationId: id });
    await f.t.run((ctx) => ctx.db.delete(id));
    await expectRejectedUnchanged(f, () => f.as("encargado").mutation(panel.marcarLlegada, { reservationId: id }), "NOT_FOUND");
  });
});

describe("S2: configuración de la ventana nocturna y ajustes", () => {
  it("sin configuración devuelve los valores por defecto: 20:00–22:00, 15 mesas de 2 personas", async () => {
    const f = await setup();
    expect(await f.as("encargado").query(panel.configuracion, {})).toEqual({ desde: "20:00", hasta: "22:00", mesas: 15, personasPorMesa: 2, toleranciaMin: 15, ventanaDias: 30, limitePorTelefono: 2 });
  });

  it("guarda, crea la fila si falta, audita y conserva el resto de la configuración", async () => {
    const f = await setup();
    const nueva = { desde: "19:00", hasta: "23:30", mesas: 55, personasPorMesa: 3, toleranciaMin: 20, ventanaDias: 14, limitePorTelefono: 3 };
    expect(await f.as("encargado").mutation(panel.guardarConfiguracion, nueva)).toEqual(nueva);
    expect(await f.as("encargado").query(panel.configuracion, {})).toEqual(nueva);
    const filas = await f.t.run((ctx) => ctx.db.query("configuracion").collect());
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({ zonaHoraria: "America/Argentina/Buenos_Aires", cierreDia: "04:00" });
    expect(filas[0].reservas).not.toHaveProperty("franjas");
    const log = await auditoria(f);
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ accion: "configuracion.reservas", entidad: "configuracion", entidadId: filas[0]._id });
    expect(log[0].antes).toMatchObject({ desde: "20:00", mesas: 15, personasPorMesa: 2 });
    expect(log[0].despues).toMatchObject({ desde: "19:00", toleranciaMin: 20 });
    // se aplica a las reservas públicas
    expect(await f.t.query(reservas.disponibilidad, { fecha: "2026-11-20", personas: 3 })).toEqual({ fecha: "2026-11-20", abierta: true, desde: "19:00", hasta: "23:30", entra: true });
  });

  it("reemplaza un documento viejo con franjas y cupo: lo guardado ya no los trae", async () => {
    const f = await setup();
    await f.t.run((ctx) =>
      ctx.db.insert("configuracion", {
        ...DEFAULT_CONFIGURACION,
        reservas: { franjas: [{ dia: 4, hora: "13:00", cupo: 5 }], cupo: 40, toleranciaMin: 15, ventanaDias: 30, limitePorTelefono: 2 },
      }),
    );
    await f.as("encargado").mutation(panel.guardarConfiguracion, CONFIG);
    const [fila] = await f.t.run((ctx) => ctx.db.query("configuracion").collect());
    expect(fila.reservas).toEqual(CONFIG);
    expect(fila.reservas).not.toHaveProperty("cupo");
  });

  it("valida horas, desde < hasta, mesas, personas por mesa y ajustes, y no cambia nada", async () => {
    const f = await listo();
    const rechazo = (c: Record<string, unknown>, msg: string) =>
      expectRejectedUnchanged(f, () => f.as("encargado").mutation(panel.guardarConfiguracion, { ...CONFIG, ...c }), "INVALID_INPUT", msg);
    const mal = MENSAJES_RESERVA.configInvalida;
    await rechazo({ desde: "25:00" }, mal);
    await rechazo({ desde: "9:00" }, mal);
    await rechazo({ hasta: "22:60" }, mal);
    await rechazo({ hasta: "" }, mal);
    await rechazo({ desde: "22:00", hasta: "22:00" }, mal);
    await rechazo({ desde: "23:00", hasta: "21:00" }, mal);
    await rechazo({ mesas: 0 }, MENSAJES_RESERVA.mesasInvalidas);
    await rechazo({ mesas: 2.5 }, MENSAJES_RESERVA.mesasInvalidas);
    await rechazo({ mesas: 201 }, MENSAJES_RESERVA.mesasInvalidas);
    await rechazo({ personasPorMesa: 0 }, MENSAJES_RESERVA.personasPorMesaInvalidas);
    await rechazo({ personasPorMesa: 1.5 }, MENSAJES_RESERVA.personasPorMesaInvalidas);
    await rechazo({ personasPorMesa: 21 }, MENSAJES_RESERVA.personasPorMesaInvalidas);
    await rechazo({ toleranciaMin: 0 }, MENSAJES_RESERVA.ajustesInvalidos);
    await rechazo({ ventanaDias: 0 }, MENSAJES_RESERVA.ajustesInvalidos);
    await rechazo({ limitePorTelefono: 0 }, MENSAJES_RESERVA.ajustesInvalidos);
  });

  it("S10: bajar las mesas por debajo de lo reservado se rechaza con la noche y la cuenta; igualarlo se acepta", async () => {
    const f = await listo();
    for (let i = 0; i < 3; i += 1) await staffCrea(f, { personas: 2, nombre: `Cliente ${i}`, telefono: `11 5555-${3000 + i}` });
    await expectRejectedUnchanged(
      f,
      () => f.as("encargado").mutation(panel.guardarConfiguracion, { ...CONFIG, mesas: 2 }),
      "CONFLICT",
      MENSAJES_RESERVA.mesasBajoReservado(2, "Jue 19/11", 3),
    );
    expect((await auditoria(f)).filter((a) => a.accion === "configuracion.reservas")).toHaveLength(0);
    const c = { ...CONFIG, mesas: 3 };
    expect(await f.as("encargado").mutation(panel.guardarConfiguracion, c)).toEqual(c);
  });

  it("S10: achicar el horario deja afuera reservas vigentes: se rechaza con la cuenta; las canceladas y las pasadas no cuentan", async () => {
    const f = await listo();
    await staffCrea(f, { hora: "21:30", telefono: "11 5555-4001" });
    await staffCrea(f, { hora: "21:45", telefono: "11 5555-4002" });
    const [cancelada] = await todas(f);
    await f.as("encargado").mutation(panel.cancelar, { reservationId: cancelada._id });
    const nueva = { ...CONFIG, desde: "20:00", hasta: "21:00" };
    await expectRejectedUnchanged(f, () => f.as("encargado").mutation(panel.guardarConfiguracion, nueva), "CONFLICT", MENSAJES_RESERVA.ventanaConReservas(1, "20:00", "21:00"));
    expect(await f.as("encargado").query(panel.configuracion, {})).toEqual(CONFIG);
    const ampliada = { ...CONFIG, hasta: "23:00" };
    expect(await f.as("encargado").mutation(panel.guardarConfiguracion, ampliada)).toEqual(ampliada);
  });

  it("acepta los extremos: de 00:00 a 23:59, 1 mesa de 1 persona y 200 mesas de 20", async () => {
    const f = await setup();
    const c = { ...CONFIG, desde: "00:00", hasta: "23:59", mesas: 1, personasPorMesa: 1 };
    expect(await f.as("encargado").mutation(panel.guardarConfiguracion, c)).toEqual(c);
    const d = { ...CONFIG, mesas: 200, personasPorMesa: 20 };
    expect(await f.as("encargado").mutation(panel.guardarConfiguracion, d)).toEqual(d);
  });
});
