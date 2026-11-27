// @vitest-environment edge-runtime
import type { Id } from "./_generated/dataModel";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
  it("lista por hora con cupo y ocupación de cada franja, con teléfono y sin token", async () => {
    const f = await listo();
    await f.t.mutation(reservas.crear, { ...RESERVA, hora: "21:30", personas: 6 });
    await f.t.mutation(reservas.crear, { ...RESERVA, nombre: "Beto Gómez", telefono: "11 4444-0001", personas: 10 });
    const agenda = await f.as("encargado").query(panel.agenda, { fecha: "2026-11-19" });
    expect(agenda.franjas).toEqual([
      { hora: "20:00", cupo: 40, ocupadas: 10 },
      { hora: "21:30", cupo: 40, ocupadas: 6 },
      { hora: "23:00", cupo: 40, ocupadas: 0 },
    ]);
    expect(agenda.reservas.map((r: { hora: string; nombre: string }) => [r.hora, r.nombre])).toEqual([
      ["20:00", "Beto Gómez"],
      ["21:30", "Ana Pérez"],
    ]);
    expect(agenda.reservas[0]).toMatchObject({ telefono: "+541144440001", estado: "confirmada", origen: "publico", personas: 10, llegadaEn: null });
    expect(JSON.stringify(agenda)).not.toContain("token");
    expect((await f.as("encargado").query(panel.agenda, { fecha: "2026-11-20" })).reservas).toEqual([]);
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
    await staffCrea(f, { personas: 36, telefono: "11 4444-0001" }); // 4 + 36 = 40
    const antes = await f.snapshot();
    const error = (await staffCrea(f, { personas: 1, telefono: "11 4444-0002" }).then(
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
    await expectRejectedUnchanged(f, () => staffCrea(f, { fecha: "2026-11-23" }), "INVALID_INPUT", MENSAJES_RESERVA.franja);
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
    await f.t.mutation(reservas.crear, { ...RESERVA, personas: 40 });
    const id = (await todas(f))[0]._id;
    await f.as("encargado").mutation(panel.cancelar, { reservationId: id });
    expect((await todas(f))[0].estado).toBe("cancelada");
    expect((await todas(f))[0].canceladaEn).toBeGreaterThanOrEqual(AHORA);
    expect((await f.t.query(reservas.disponibilidad, { fecha: "2026-11-19" })).franjas[0]).toEqual({ hora: "20:00", libre: 40 });
    expect((await auditoria(f)).map((a) => a.accion)).toEqual(["reservations.cancel"]);
  });

  it("marcar no presentada: solo cuando la franja ya empezó; libera el cupo", async () => {
    const f = await listo();
    const id = await una(f);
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

describe("S2: configuración de franjas y ajustes", () => {
  it("sin configuración devuelve los valores por defecto: ninguna franja", async () => {
    const f = await setup();
    expect(await f.as("encargado").query(panel.configuracion, {})).toEqual({ franjas: [], toleranciaMin: 15, ventanaDias: 30, limitePorTelefono: 2 });
  });

  it("guarda, crea la fila si falta, audita y conserva el resto de la configuración", async () => {
    const f = await setup();
    const nueva = { franjas: [{ dia: 5, hora: "21:00", cupo: 30 }, { dia: 5, hora: "22:30", cupo: 20 }], toleranciaMin: 20, ventanaDias: 14, limitePorTelefono: 3 };
    expect(await f.as("encargado").mutation(panel.guardarConfiguracion, nueva)).toEqual(nueva);
    expect(await f.as("encargado").query(panel.configuracion, {})).toEqual(nueva);
    const filas = await f.t.run((ctx) => ctx.db.query("configuracion").collect());
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({ zonaHoraria: "America/Argentina/Buenos_Aires", cierreDia: "04:00" });
    const log = await auditoria(f);
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ accion: "configuracion.reservas", entidad: "configuracion", entidadId: filas[0]._id });
    expect(log[0].antes).toMatchObject({ franjas: [] });
    expect(log[0].despues).toMatchObject({ toleranciaMin: 20 });
    // se aplica: viernes 20/11 21:00
    expect((await f.t.query(reservas.disponibilidad, { fecha: "2026-11-20" })).franjas).toEqual([{ hora: "21:00", libre: 30 }, { hora: "22:30", libre: 20 }]);
  });

  it("valida horas, cupo, días, duplicados y ajustes, y no cambia nada", async () => {
    const f = await listo();
    const rechazo = (c: Record<string, unknown>, msg: string) =>
      expectRejectedUnchanged(f, () => f.as("encargado").mutation(panel.guardarConfiguracion, { ...CONFIG, ...c }), "INVALID_INPUT", msg);
    const mal = MENSAJES_RESERVA.configInvalida;
    await rechazo({ franjas: [{ dia: 4, hora: "25:00", cupo: 10 }] }, mal);
    await rechazo({ franjas: [{ dia: 4, hora: "9:00", cupo: 10 }] }, mal);
    await rechazo({ franjas: [{ dia: 4, hora: "20:00", cupo: 0 }] }, mal);
    await rechazo({ franjas: [{ dia: 4, hora: "20:00", cupo: 2.5 }] }, mal);
    await rechazo({ franjas: [{ dia: 7, hora: "20:00", cupo: 10 }] }, mal);
    await rechazo({ franjas: [{ dia: 4, hora: "20:00", cupo: 10 }, { dia: 4, hora: "20:00", cupo: 5 }] }, mal);
    await rechazo({ toleranciaMin: 0 }, MENSAJES_RESERVA.ajustesInvalidos);
    await rechazo({ ventanaDias: 0 }, MENSAJES_RESERVA.ajustesInvalidos);
    await rechazo({ limitePorTelefono: 0 }, MENSAJES_RESERVA.ajustesInvalidos);
  });

  it("la misma hora en días distintos es válida", async () => {
    const f = await setup();
    await f.as("encargado").mutation(panel.guardarConfiguracion, { ...CONFIG, franjas: [{ dia: 4, hora: "20:00", cupo: 10 }, { dia: 5, hora: "20:00", cupo: 10 }] });
    expect((await f.as("encargado").query(panel.configuracion, {})).franjas).toHaveLength(2);
  });
});
