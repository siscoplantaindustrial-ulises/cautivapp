import { describe, expect, it } from "vitest";
import {
  CONFIG_VIANDAS_DEFAULT,
  MENSAJES_VIANDAS,
  diasPedibles,
  fechaDelBar,
  fechaMasDias,
  fechaValida,
  instanteEn,
  prepararPlato,
  validarConfigViandas,
} from "./viandas";

const ZONA = "America/Argentina/Buenos_Aires";
const ar = (fechaHora: string) => Date.parse(`${fechaHora}:00-03:00`);

describe("bar calendar (S6)", () => {
  it("fechaDelBar reads the calendar day in the bar's zone, not UTC", () => {
    expect(fechaDelBar(ar("2026-11-19T09:00"), ZONA)).toBe("2026-11-19");
    // 22:30 in Buenos Aires is already the 20th in UTC.
    expect(fechaDelBar(ar("2026-11-19T22:30"), ZONA)).toBe("2026-11-19");
    expect(fechaDelBar(ar("2026-11-20T00:10"), ZONA)).toBe("2026-11-20");
  });

  it("fechaMasDias crosses months and years", () => {
    expect(fechaMasDias("2026-11-30", 1)).toBe("2026-12-01");
    expect(fechaMasDias("2026-12-31", 1)).toBe("2027-01-01");
    expect(fechaMasDias("2026-11-19", -1)).toBe("2026-11-18");
  });

  it("fechaValida accepts real YYYY-MM-DD days only", () => {
    expect(fechaValida("2026-11-19")).toBe(true);
    expect(fechaValida("2026-02-30")).toBe(false);
    expect(fechaValida("2026-11-9")).toBe(false);
    expect(fechaValida("hoy")).toBe(false);
  });

  it("L2: only today and tomorrow can be ordered", () => {
    expect(diasPedibles(ar("2026-11-19T09:00"), ZONA)).toEqual(["2026-11-19", "2026-11-20"]);
  });

  it("instanteEn is the UTC instant of a bar wall-clock time on that day", () => {
    expect(instanteEn("2026-11-19", "11:00", ZONA)).toBe(ar("2026-11-19T11:00"));
  });
});

describe("S2 S11: single pickup franja and cierre (L20, L21)", () => {
  const retiro = { desde: "12:00", hasta: "14:00" };

  it("defaults are franja 12:00–14:00 and cierre 11:00", () => {
    expect(CONFIG_VIANDAS_DEFAULT).toEqual({ cierre: "11:00", retiro });
    expect(validarConfigViandas(CONFIG_VIANDAS_DEFAULT)).toBeNull();
  });

  it("S11: cierre must be before the franja starts", () => {
    expect(validarConfigViandas({ cierre: "11:59", retiro })).toBeNull();
    expect(validarConfigViandas({ cierre: "12:00", retiro })).toBe(MENSAJES_VIANDAS.cierreTarde);
    expect(validarConfigViandas({ cierre: "12:15", retiro })).toBe(MENSAJES_VIANDAS.cierreTarde);
  });

  it("the franja ends after it starts, on the same day", () => {
    expect(validarConfigViandas({ cierre: "11:00", retiro: { desde: "13:00", hasta: "12:00" } })).toBe(MENSAJES_VIANDAS.franjaInvalida);
    expect(validarConfigViandas({ cierre: "11:00", retiro: { desde: "12:00", hasta: "12:00" } })).toBe(MENSAJES_VIANDAS.franjaInvalida);
  });

  it("hours use HH:MM", () => {
    expect(validarConfigViandas({ cierre: "11", retiro })).toBe(MENSAJES_VIANDAS.horaInvalida);
    expect(validarConfigViandas({ cierre: "11:00", retiro: { desde: "12:00", hasta: "25:00" } })).toBe(MENSAJES_VIANDAS.horaInvalida);
  });
});

describe("S2 S11: plato", () => {
  const base = { nombre: "Milanesa", precio: 850000, cupo: 8, guarniciones: ["Puré", "Ensalada"] };

  it("trims the texts and drops repeated guarniciones (case-insensitive)", () => {
    expect(prepararPlato({ ...base, nombre: "  Milanesa   napolitana ", descripcion: "  con jamón ", guarniciones: [" Puré ", "puré", "Ensalada"] })).toEqual({
      plato: { nombre: "Milanesa napolitana", descripcion: "con jamón", precio: 850000, cupo: 8, guarniciones: ["Puré", "Ensalada"] },
    });
  });

  it("an empty descripción is dropped and a plato may have no guarnición", () => {
    expect(prepararPlato({ ...base, descripcion: "  ", guarniciones: [] })).toEqual({
      plato: { nombre: "Milanesa", precio: 850000, cupo: 8, guarniciones: [] },
    });
  });

  it("S11: cupo is an integer ≥ 1", () => {
    for (const cupo of [0, -1, 1.5, Number.NaN]) {
      expect(prepararPlato({ ...base, cupo })).toEqual({ error: MENSAJES_VIANDAS.cupoInvalido });
    }
    expect(prepararPlato({ ...base, cupo: 1 })).toHaveProperty("plato");
  });

  it("rejects invalid nombre, descripción, precio and guarniciones", () => {
    expect(prepararPlato({ ...base, nombre: "M" })).toEqual({ error: MENSAJES_VIANDAS.nombreInvalido });
    expect(prepararPlato({ ...base, nombre: "x".repeat(61) })).toEqual({ error: MENSAJES_VIANDAS.nombreInvalido });
    expect(prepararPlato({ ...base, descripcion: "x".repeat(301) })).toEqual({ error: MENSAJES_VIANDAS.descripcionLarga });
    for (const precio of [0, -100, 10.5]) {
      expect(prepararPlato({ ...base, precio })).toEqual({ error: MENSAJES_VIANDAS.precioInvalido });
    }
    expect(prepararPlato({ ...base, guarniciones: ["P"] })).toEqual({ error: MENSAJES_VIANDAS.guarnicionInvalida });
    expect(prepararPlato({ ...base, guarniciones: ["x".repeat(41)] })).toEqual({ error: MENSAJES_VIANDAS.guarnicionInvalida });
  });
});
