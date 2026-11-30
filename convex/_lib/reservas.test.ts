import { describe, expect, it } from "vitest";
import {
  DEFAULT_RESERVAS,
  MENSAJES_RESERVA,
  TRANSICIONES,
  diasEntre,
  fechaMas,
  hoy,
  inicioDeFranja,
  parseFecha,
  puedeTransitar,
  validarConfigReservas,
  type Estado,
} from "./reservas";

const ZONA = "America/Argentina/Buenos_Aires";

describe("S8: transiciones de estado", () => {
  it("son exactamente las de la spec", () => {
    expect(TRANSICIONES).toEqual({
      pendiente: ["confirmada", "rechazada", "cancelada"],
      confirmada: ["cancelada", "finalizada", "no_presentada"],
      rechazada: [],
      cancelada: [],
      finalizada: [],
      no_presentada: [],
    });
  });

  it("todo par no listado es ilegal", () => {
    const estados = Object.keys(TRANSICIONES) as Estado[];
    for (const de of estados) for (const a of estados) expect(puedeTransitar(de, a)).toBe(TRANSICIONES[de].includes(a));
    expect(puedeTransitar("confirmada", "pendiente")).toBe(false);
    expect(puedeTransitar("pendiente", "finalizada")).toBe(false);
  });
});

describe("fechas en la hora del bar", () => {
  it("parseFecha acepta fechas reales y rechaza el resto", () => {
    expect(parseFecha("2026-11-19")).toEqual([2026, 11, 19]);
    for (const x of ["2026-02-30", "2026-13-01", "26-11-19", "2026-1-9", "", "hoy"]) expect(parseFecha(x)).toBeNull();
  });

  it("hoy usa la zona del bar, no UTC", () => {
    expect(hoy(Date.parse("2026-11-20T01:30:00Z"), ZONA)).toBe("2026-11-19"); // 22:30 en Buenos Aires
  });

  it("fechaMas y diasEntre cruzan meses y años", () => {
    expect(fechaMas("2026-12-31", 1)).toBe("2027-01-01");
    expect(fechaMas("2026-11-19", 30)).toBe("2026-12-19");
    expect(diasEntre("2026-11-19", "2026-12-20")).toBe(31);
    expect(diasEntre("2026-11-19", "2026-11-18")).toBe(-1);
  });

  it("inicioDeFranja es el instante UTC de la hora del bar", () => {
    expect(inicioDeFranja("2026-11-19", "20:00", ZONA)).toBe(Date.parse("2026-11-19T23:00:00Z"));
  });
});

describe("S2: validación de la configuración", () => {
  const ok = { ...DEFAULT_RESERVAS, franjas: [{ dia: 4, hora: "20:00", cupo: 40 }] };
  it("acepta la configuración por defecto y una válida", () => {
    expect(validarConfigReservas(DEFAULT_RESERVAS)).toBeNull();
    expect(validarConfigReservas(ok)).toBeNull();
  });
  it("rechaza hora inválida, cupo menor a 1, día fuera de rango y horas repetidas el mismo día", () => {
    const mal = MENSAJES_RESERVA.configInvalida;
    expect(validarConfigReservas({ ...ok, franjas: [{ dia: 4, hora: "24:00", cupo: 1 }] })).toBe(mal);
    expect(validarConfigReservas({ ...ok, franjas: [{ dia: 4, hora: "20:00", cupo: 0 }] })).toBe(mal);
    expect(validarConfigReservas({ ...ok, franjas: [{ dia: -1, hora: "20:00", cupo: 1 }] })).toBe(mal);
    expect(validarConfigReservas({ ...ok, franjas: [ok.franjas[0], ok.franjas[0]] })).toBe(mal);
  });
  it("rechaza ajustes fuera de rango", () => {
    expect(validarConfigReservas({ ...ok, toleranciaMin: 0 })).toBe(MENSAJES_RESERVA.ajustesInvalidos);
    expect(validarConfigReservas({ ...ok, ventanaDias: 366 })).toBe(MENSAJES_RESERVA.ajustesInvalidos);
    expect(validarConfigReservas({ ...ok, limitePorTelefono: 0.5 })).toBe(MENSAJES_RESERVA.ajustesInvalidos);
  });
});
