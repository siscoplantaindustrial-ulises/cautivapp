// @vitest-environment edge-runtime
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MENSAJES_RESERVA } from "./_lib/reservas";
import { setup } from "./_test/access.fixture";
import { AHORA, RESERVA, ar, configurar, panel, reservas, todas } from "./_test/reservas.helper";
import type { Fixture } from "./_test/access.fixture";

const outcome = (p: Promise<unknown>) =>
  p.then(
    () => "ok" as const,
    (e: { data?: { code?: string; message?: string } }) => e.data,
  );

describe("R2: reservas simultáneas nunca superan el cupo", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AHORA);
  });
  afterEach(() => vi.useRealTimers());

  it("Dos reservas simultáneas por el último lugar → una", async () => {
    const f = await setup();
    await configurar(f);
    await f.t.mutation(reservas.crear, { ...RESERVA, personas: 39 });
    const resultados = await Promise.all([
      outcome(f.t.mutation(reservas.crear, { ...RESERVA, personas: 1, nombre: "Uno Uno", telefono: "11 4444-0001" })),
      outcome(f.t.mutation(reservas.crear, { ...RESERVA, personas: 1, nombre: "Dos Dos", telefono: "11 4444-0002" })),
    ]);
    expect(resultados.filter((r) => r === "ok")).toHaveLength(1);
    const rechazo = resultados.find((r) => r !== "ok");
    expect(rechazo).toMatchObject({ code: "CONFLICT", message: MENSAJES_RESERVA.sinCupo });
    const rows = await todas(f);
    expect(rows).toHaveLength(2);
    expect(rows.reduce((a, r) => a + r.personas, 0)).toBe(40);
    expect((await f.t.query(reservas.disponibilidad, { fecha: "2026-11-19" })).franjas.some((x: { hora: string }) => x.hora === "20:00")).toBe(false);
  });

  it("varias reservas públicas y del panel a la vez: el total ocupado nunca pasa de 40", async () => {
    const f = await setup();
    await configurar(f);
    const tel = (n: number) => `11 5000-${String(1000 + n)}`;
    const calls: Promise<unknown>[] = [];
    for (let i = 0; i < 6; i++) calls.push(outcome(f.t.mutation(reservas.crear, { ...RESERVA, personas: 9, nombre: `Cliente ${i}`, telefono: tel(i) })));
    for (let i = 6; i < 9; i++) calls.push(outcome(f.as("encargado").mutation(panel.crear, { ...RESERVA, personas: 9, nombre: `Cliente ${i}`, telefono: tel(i) })));
    const resultados = await Promise.all(calls);
    expect(resultados.filter((r) => r === "ok")).toHaveLength(4); // 4 × 9 = 36; la quinta (45) no entra
    const total = (await todas(f)).reduce((a, r) => a + r.personas, 0);
    expect(total).toBe(36);
  });
});

describe("S7 R4: no presentada automática", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(AHORA);
  });
  afterEach(() => vi.useRealTimers());

  const estado = async (f: Fixture) => (await todas(f))[0].estado;

  it("pasada la tolerancia (franja + 15 min) una confirmada pasa a no_presentada y libera el cupo", async () => {
    const f = await setup();
    await configurar(f);
    await f.t.mutation(reservas.crear, { ...RESERVA, personas: 40 });
    expect((await f.t.query(reservas.disponibilidad, { fecha: "2026-11-19" })).franjas.map((x: { hora: string }) => x.hora)).not.toContain("20:00");
    await f.t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(vi.getMockedSystemTime()?.getTime()).toBe(ar("2026-11-19T20:15"));
    const [r] = await todas(f);
    expect(r).toMatchObject({ estado: "no_presentada", noPresentadaEn: ar("2026-11-19T20:15") });
    vi.setSystemTime(ar("2026-11-19T20:20"));
    // la franja ya empezó: no se vuelve a ofrecer, pero la ocupación quedó libre para el panel
    expect((await f.as("encargado").query(panel.agenda, { fecha: "2026-11-19" })).franjas[0]).toEqual({ hora: "20:00", cupo: 40, ocupadas: 0 });
  });

  it("antes de vencer la tolerancia sigue confirmada", async () => {
    const f = await setup();
    await configurar(f);
    await f.t.mutation(reservas.crear, RESERVA);
    await vi.advanceTimersByTimeAsync(ar("2026-11-19T20:14") - AHORA);
    await f.t.finishInProgressScheduledFunctions();
    expect(await estado(f)).toBe("confirmada");
    await vi.advanceTimersByTimeAsync(60_000);
    await f.t.finishInProgressScheduledFunctions();
    expect(await estado(f)).toBe("no_presentada");
  });

  it("marcar llegada antes de la tolerancia evita el no presentada", async () => {
    const f = await setup();
    await configurar(f);
    await f.t.mutation(reservas.crear, RESERVA);
    const id = (await todas(f))[0]._id;
    await vi.advanceTimersByTimeAsync(ar("2026-11-19T20:10") - AHORA);
    await f.as("encargado").mutation(panel.marcarLlegada, { reservationId: id });
    await f.t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await estado(f)).toBe("finalizada");
  });

  it("una reserva cancelada no cambia al vencer la tolerancia", async () => {
    const f = await setup();
    await configurar(f);
    const { token } = await f.t.mutation(reservas.crear, RESERVA);
    await f.t.mutation(reservas.cancelar, { token });
    await f.t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await estado(f)).toBe("cancelada");
  });

  it("usa la tolerancia configurada", async () => {
    const f = await setup();
    await configurar(f, { franjas: [{ dia: 4, hora: "20:00", cupo: 40 }], toleranciaMin: 30, ventanaDias: 30, limitePorTelefono: 2 });
    await f.t.mutation(reservas.crear, RESERVA);
    await vi.advanceTimersByTimeAsync(ar("2026-11-19T20:29") - AHORA);
    await f.t.finishInProgressScheduledFunctions();
    expect(await estado(f)).toBe("confirmada");
    await f.t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await estado(f)).toBe("no_presentada");
  });

  it("si la tolerancia se aumentó después de reservar, espera al nuevo plazo", async () => {
    const f = await setup();
    await configurar(f);
    await f.t.mutation(reservas.crear, RESERVA);
    await f.as("encargado").mutation(panel.guardarConfiguracion, { franjas: [{ dia: 4, hora: "20:00", cupo: 40 }], toleranciaMin: 30, ventanaDias: 30, limitePorTelefono: 2 });
    await vi.advanceTimersByTimeAsync(ar("2026-11-19T20:16") - AHORA);
    await f.t.finishInProgressScheduledFunctions();
    expect(await estado(f)).toBe("confirmada");
    await f.t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await estado(f)).toBe("no_presentada");
  });
});
