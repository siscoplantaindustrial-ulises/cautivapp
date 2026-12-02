import { describe, expect, it } from "vitest";
import {
  DEFAULT_RESERVAS,
  mesasDe,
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

describe("S13: mesas de una reserva", () => {
  it("ceil(personas / personas por mesa)", () => {
    expect([1, 2, 3, 4, 5, 6].map((p) => mesasDe(p, 2))).toEqual([1, 1, 2, 2, 3, 3]);
    expect([1, 4, 5, 8, 9].map((p) => mesasDe(p, 4))).toEqual([1, 1, 2, 2, 3]);
    expect(mesasDe(40, 2)).toBe(20);
  });
});

describe("S2: validación de la configuración", () => {
  const ok = { ...DEFAULT_RESERVAS };
  it("el valor por defecto es 20:00–22:00, 15 mesas de 2 personas, y es válido", () => {
    expect(DEFAULT_RESERVAS).toEqual({ desde: "20:00", hasta: "22:00", mesas: 15, personasPorMesa: 2, toleranciaMin: 15, ventanaDias: 30, limitePorTelefono: 2 });
    expect(validarConfigReservas(DEFAULT_RESERVAS)).toBeNull();
  });
  it("rechaza horas inválidas y desde que no es anterior a hasta", () => {
    const mal = MENSAJES_RESERVA.configInvalida;
    expect(validarConfigReservas({ ...ok, desde: "24:00" })).toBe(mal);
    expect(validarConfigReservas({ ...ok, hasta: "9:00" })).toBe(mal);
    expect(validarConfigReservas({ ...ok, desde: "22:00", hasta: "22:00" })).toBe(mal);
    expect(validarConfigReservas({ ...ok, desde: "22:01", hasta: "22:00" })).toBe(mal);
    expect(validarConfigReservas({ ...ok, desde: "00:00", hasta: "00:01" })).toBeNull();
  });
  it("rechaza mesas menores a 1, decimales o mayores a 200", () => {
    for (const mesas of [0, -5, 2.5, 201]) expect(validarConfigReservas({ ...ok, mesas })).toBe(MENSAJES_RESERVA.mesasInvalidas);
    expect(validarConfigReservas({ ...ok, mesas: 1 })).toBeNull();
    expect(validarConfigReservas({ ...ok, mesas: 200 })).toBeNull();
  });
  it("rechaza personas por mesa menores a 1, decimales o mayores a 20", () => {
    for (const personasPorMesa of [0, -1, 1.5, 21]) expect(validarConfigReservas({ ...ok, personasPorMesa })).toBe(MENSAJES_RESERVA.personasPorMesaInvalidas);
    expect(validarConfigReservas({ ...ok, personasPorMesa: 1 })).toBeNull();
    expect(validarConfigReservas({ ...ok, personasPorMesa: 20 })).toBeNull();
  });
  it("rechaza ajustes fuera de rango", () => {
    expect(validarConfigReservas({ ...ok, toleranciaMin: 0 })).toBe(MENSAJES_RESERVA.ajustesInvalidos);
    expect(validarConfigReservas({ ...ok, ventanaDias: 366 })).toBe(MENSAJES_RESERVA.ajustesInvalidos);
    expect(validarConfigReservas({ ...ok, limitePorTelefono: 0.5 })).toBe(MENSAJES_RESERVA.ajustesInvalidos);
  });
});
