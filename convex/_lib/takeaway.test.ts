import { describe, expect, it } from "vitest";
import { DEFAULT_TAKE_AWAY, MENSAJES_TAKE_AWAY, abiertoEn, franjasDeRetiro, resolverRetiro, validarConfigTakeAway, type TakeAway } from "./takeaway";

const ZONA = "America/Argentina/Buenos_Aires";
/** Wall-clock time in Buenos Aires (UTC-3, no DST). 2026-11-19 is a Thursday (dia 4). */
const ar = (fechaHora: string) => Date.parse(`${fechaHora}:00-03:00`);
const JUEVES = 4;
const cena: TakeAway = { ...DEFAULT_TAKE_AWAY, horario: [{ dia: JUEVES, desde: "20:00", hasta: "00:30" }] };

describe("S4: abiertoEn (franjas por día de la semana)", () => {
  it("is open inside the day's franja and closed outside it", () => {
    expect(abiertoEn(ar("2026-11-19T21:00"), ZONA, cena.horario)).toBe(true);
    expect(abiertoEn(ar("2026-11-19T20:00"), ZONA, cena.horario)).toBe(true);
    expect(abiertoEn(ar("2026-11-19T19:59"), ZONA, cena.horario)).toBe(false);
    expect(abiertoEn(ar("2026-11-20T21:00"), ZONA, cena.horario)).toBe(false);
  });

  it("a franja that ends after midnight stays open into the next calendar day", () => {
    expect(abiertoEn(ar("2026-11-20T00:15"), ZONA, cena.horario)).toBe(true);
    expect(abiertoEn(ar("2026-11-20T00:30"), ZONA, cena.horario)).toBe(false);
  });

  it("an empty horario is always closed", () => {
    expect(abiertoEn(ar("2026-11-19T21:00"), ZONA, [])).toBe(false);
  });
});

describe("S4: franjasDeRetiro (cada 15 minutos, con anticipación mínima)", () => {
  it("offers every 15 minutes from now + anticipación until the franja ends", () => {
    const franjas = franjasDeRetiro(ar("2026-11-19T21:02"), ZONA, "04:00", cena);
    expect(franjas[0]).toBe(ar("2026-11-19T21:30"));
    expect(franjas.at(-1)).toBe(ar("2026-11-20T00:15"));
    expect(franjas).toHaveLength(12);
    for (let i = 1; i < franjas.length; i++) expect(franjas[i] - franjas[i - 1]).toBe(15 * 60_000);
  });

  it("includes a later franja of the same bar day", () => {
    const dosTurnos: TakeAway = {
      ...DEFAULT_TAKE_AWAY,
      horario: [
        { dia: JUEVES, desde: "11:30", hasta: "15:00" },
        { dia: JUEVES, desde: "20:00", hasta: "23:00" },
      ],
    };
    const franjas = franjasDeRetiro(ar("2026-11-19T12:00"), ZONA, "04:00", dosTurnos);
    expect(franjas[0]).toBe(ar("2026-11-19T12:30"));
    expect(franjas).toContain(ar("2026-11-19T14:45"));
    expect(franjas).not.toContain(ar("2026-11-19T15:00"));
    expect(franjas).toContain(ar("2026-11-19T20:00"));
    expect(franjas.at(-1)).toBe(ar("2026-11-19T22:45"));
  });

  it("stops at the end of the bar's day (cierreDia)", () => {
    const largo: TakeAway = { ...DEFAULT_TAKE_AWAY, horario: [{ dia: JUEVES, desde: "20:00", hasta: "05:00" }] };
    expect(franjasDeRetiro(ar("2026-11-20T03:00"), ZONA, "04:00", largo)).toEqual([ar("2026-11-20T03:30"), ar("2026-11-20T03:45")]);
  });

  it("uses the configured anticipación", () => {
    const franjas = franjasDeRetiro(ar("2026-11-19T21:02"), ZONA, "04:00", { ...cena, anticipacionMinutos: 45 });
    expect(franjas[0]).toBe(ar("2026-11-19T22:00"));
  });

  it("offers nothing while paused or closed", () => {
    expect(franjasDeRetiro(ar("2026-11-19T21:02"), ZONA, "04:00", { ...cena, pausado: true })).toEqual([]);
    expect(franjasDeRetiro(ar("2026-11-19T19:00"), ZONA, "04:00", cena)).toEqual([]);
  });
});

describe("S4 R1: resolverRetiro", () => {
  const ahora = ar("2026-11-19T21:02");

  it("lo antes posible = now + tiempo de preparación", () => {
    expect(resolverRetiro(ahora, ZONA, "04:00", cena, { tipo: "lo_antes_posible" })).toEqual({ ok: true, retiroEn: ahora + 20 * 60_000 });
    expect(resolverRetiro(ahora, ZONA, "04:00", { ...cena, preparacionMinutos: 35 }, { tipo: "lo_antes_posible" })).toEqual({
      ok: true,
      retiroEn: ahora + 35 * 60_000,
    });
  });

  it("accepts an offered franja", () => {
    expect(resolverRetiro(ahora, ZONA, "04:00", cena, { tipo: "franja", en: ar("2026-11-19T22:00") })).toEqual({
      ok: true,
      retiroEn: ar("2026-11-19T22:00"),
    });
  });

  it("rejects a franja before the anticipación, off the 15-minute grid or outside the horario", () => {
    for (const en of [ar("2026-11-19T21:15"), ar("2026-11-19T22:05"), ar("2026-11-20T00:30"), ar("2026-11-20T21:00")]) {
      expect(resolverRetiro(ahora, ZONA, "04:00", cena, { tipo: "franja", en })).toEqual({ ok: false, mensaje: MENSAJES_TAKE_AWAY.franjaInvalida });
    }
  });

  it("R1: with take away paused, nothing is confirmed", () => {
    expect(resolverRetiro(ahora, ZONA, "04:00", { ...cena, pausado: true }, { tipo: "lo_antes_posible" })).toEqual({
      ok: false,
      mensaje: MENSAJES_TAKE_AWAY.pausado,
    });
  });

  it("R1: outside the horario, nothing is confirmed (even for a later franja)", () => {
    const antes = ar("2026-11-19T19:00");
    expect(resolverRetiro(antes, ZONA, "04:00", cena, { tipo: "lo_antes_posible" })).toEqual({ ok: false, mensaje: MENSAJES_TAKE_AWAY.cerrado });
    expect(resolverRetiro(antes, ZONA, "04:00", cena, { tipo: "franja", en: ar("2026-11-19T21:00") })).toEqual({
      ok: false,
      mensaje: MENSAJES_TAKE_AWAY.cerrado,
    });
  });
});

describe("S4: validarConfigTakeAway", () => {
  const valida = { horario: cena.horario, preparacionMinutos: 20, anticipacionMinutos: 20 };

  it("accepts a valid configuration", () => {
    expect(validarConfigTakeAway(valida)).toBeNull();
    expect(validarConfigTakeAway({ ...valida, horario: [] })).toBeNull();
  });

  it("rejects a bad day, hour or empty franja", () => {
    for (const franja of [
      { dia: 7, desde: "20:00", hasta: "23:00" },
      { dia: -1, desde: "20:00", hasta: "23:00" },
      { dia: 1.5, desde: "20:00", hasta: "23:00" },
      { dia: 1, desde: "24:00", hasta: "23:00" },
      { dia: 1, desde: "9:00", hasta: "23:00" },
      { dia: 1, desde: "20:00", hasta: "23:60" },
      { dia: 1, desde: "20:00", hasta: "20:00" },
    ]) {
      expect(validarConfigTakeAway({ ...valida, horario: [franja] })).toBe(MENSAJES_TAKE_AWAY.horarioInvalido);
    }
  });

  it("rejects minutes that are not an integer between 1 and 240", () => {
    for (const malo of [0, -5, 7.5, 241]) {
      expect(validarConfigTakeAway({ ...valida, preparacionMinutos: malo })).toBe(MENSAJES_TAKE_AWAY.minutosInvalidos);
      expect(validarConfigTakeAway({ ...valida, anticipacionMinutos: malo })).toBe(MENSAJES_TAKE_AWAY.minutosInvalidos);
    }
  });
});
