// @vitest-environment edge-runtime
import { makeFunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_CONFIGURACION } from "./_lib/configuracion";
import { MENSAJES_TAKE_AWAY } from "./_lib/takeaway";
import { MSG, expectRejectedUnchanged, setup } from "./_test/access.fixture";

const takeaway = {
  estado: makeFunctionReference<"query">("takeaway:estado"),
  configuracion: makeFunctionReference<"query">("takeaway:configuracion"),
  guardarConfiguracion: makeFunctionReference<"mutation">("takeaway:guardarConfiguracion"),
  cambiarPausa: makeFunctionReference<"mutation">("takeaway:cambiarPausa"),
};

/** Wall-clock time in Buenos Aires (UTC-3). 2026-11-19 is a Thursday (dia 4). */
const ar = (fechaHora: string) => Date.parse(`${fechaHora}:00-03:00`);
const horario = [{ dia: 4, desde: "20:00", hasta: "00:30" }];
const config = { horario, preparacionMinutos: 20, anticipacionMinutos: 20 };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(ar("2026-11-19T21:02"));
});
afterEach(() => vi.useRealTimers());

describe("S4 S9: take away settings", () => {
  it("without settings, take away is closed with the defaults (20 min preparación and anticipación)", async () => {
    const f = await setup();
    expect(await f.t.query(takeaway.estado, {})).toEqual({ abierto: false, pausado: false, preparacionMinutos: 20, franjas: [] });
    expect(await f.as("cocina").query(takeaway.configuracion, {})).toEqual({
      horario: [],
      pausado: false,
      preparacionMinutos: 20,
      anticipacionMinutos: 20,
    });
  });

  it("guardarConfiguracion (settings.manage) opens take away inside the horario; estado is public", async () => {
    const f = await setup();
    await f.as("dueno").mutation(takeaway.guardarConfiguracion, config);
    const estado = await f.t.query(takeaway.estado, {});
    expect(estado.abierto).toBe(true);
    expect(estado.franjas[0]).toBe(ar("2026-11-19T21:30"));
    expect(estado.franjas).toHaveLength(12);
    expect(await f.as("cocina").query(takeaway.configuracion, {})).toEqual({ ...config, pausado: false });
  });

  it("guardarConfiguracion keeps the rest of the bar settings when the row exists", async () => {
    const f = await setup();
    await f.t.run((ctx) => ctx.db.insert("configuracion", { zonaHoraria: "America/Argentina/Buenos_Aires", moneda: "USD", redondeoCentavos: 100, cierreDia: "05:00" }));
    await f.as("dueno").mutation(takeaway.guardarConfiguracion, config);
    const rows = await f.t.run((ctx) => ctx.db.query("configuracion").collect());
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ moneda: "USD", redondeoCentavos: 100, cierreDia: "05:00" });
  });

  it("guardarConfiguracion creates the row with the bar defaults when there is none", async () => {
    const f = await setup();
    await f.as("dueno").mutation(takeaway.guardarConfiguracion, config);
    const rows = await f.t.run((ctx) => ctx.db.query("configuracion").collect());
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject(DEFAULT_CONFIGURACION);
  });

  it("guardarConfiguracion needs settings.manage", async () => {
    const f = await setup();
    await expectRejectedUnchanged(f, () => f.as("encargado").mutation(takeaway.guardarConfiguracion, config), "FORBIDDEN", MSG.noPermission);
  });

  it("guardarConfiguracion rejects an invalid horario or minutes and leaves data unchanged", async () => {
    const f = await setup();
    await expectRejectedUnchanged(
      f,
      () => f.as("dueno").mutation(takeaway.guardarConfiguracion, { ...config, horario: [{ dia: 4, desde: "20:00", hasta: "20:00" }] }),
      "INVALID_INPUT",
      MENSAJES_TAKE_AWAY.horarioInvalido,
    );
    await expectRejectedUnchanged(
      f,
      () => f.as("dueno").mutation(takeaway.guardarConfiguracion, { ...config, anticipacionMinutos: 0 }),
      "INVALID_INPUT",
      MENSAJES_TAKE_AWAY.minutosInvalidos,
    );
  });

  it("S9: cambiarPausa (orders.cancel) pauses and resumes take away", async () => {
    const f = await setup();
    await f.as("dueno").mutation(takeaway.guardarConfiguracion, config);
    await f.as("encargado").mutation(takeaway.cambiarPausa, { pausado: true });
    expect(await f.t.query(takeaway.estado, {})).toEqual({ abierto: false, pausado: true, preparacionMinutos: 20, franjas: [] });
    await f.as("encargado").mutation(takeaway.cambiarPausa, { pausado: false });
    expect((await f.t.query(takeaway.estado, {})).abierto).toBe(true);
  });

  it("guardarConfiguracion keeps the pause", async () => {
    const f = await setup();
    await f.as("dueno").mutation(takeaway.cambiarPausa, { pausado: true });
    await f.as("dueno").mutation(takeaway.guardarConfiguracion, config);
    expect((await f.t.query(takeaway.estado, {})).pausado).toBe(true);
  });

  it("S9: cambiarPausa needs orders.cancel", async () => {
    const f = await setup();
    await expectRejectedUnchanged(f, () => f.as("mozo").mutation(takeaway.cambiarPausa, { pausado: true }), "FORBIDDEN", MSG.noPermission);
  });
});
