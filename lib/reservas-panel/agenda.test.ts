import { describe, expect, it } from "vitest";
import { accionesDe, hoyDelBar, moverDia, ordenarPorHora, porcentajeOcupado, resumenDeNoche, type ReservaVista } from "./agenda";

const r = (over: Partial<ReservaVista>): ReservaVista => ({
  id: "r1",
  hora: "20:00",
  inicioEn: Date.parse("2026-11-19T20:00:00-03:00"),
  personas: 4,
  mesas: 2,
  nombre: "Ana",
  telefono: "+541155551234",
  observaciones: null,
  estado: "confirmada",
  ...over,
});

describe("hoyDelBar / moverDia", () => {
  it("hoy es el día del bar, no el UTC", () => {
    expect(hoyDelBar(Date.parse("2026-11-20T01:00:00Z"), "America/Argentina/Buenos_Aires")).toBe("2026-11-19");
  });
  it("mueve de a días cruzando mes y año", () => {
    expect(moverDia("2026-11-30", 1)).toBe("2026-12-01");
    expect(moverDia("2026-01-01", -1)).toBe("2025-12-31");
  });
});

describe("resumenDeNoche", () => {
  it("mesas ocupadas, total y libres de la noche, con el porcentaje de la barra", () => {
    expect(resumenDeNoche({ mesas: 15, mesasOcupadas: 6 })).toEqual({ mesasOcupadas: 6, mesas: 15, libres: 9, porcentaje: 40 });
  });
  it("mesas libres nunca bajan de cero y el porcentaje topa en 100", () => {
    expect(resumenDeNoche({ mesas: 4, mesasOcupadas: 6 })).toEqual({ mesasOcupadas: 6, mesas: 4, libres: 0, porcentaje: 100 });
  });
});

describe("ordenarPorHora", () => {
  it("ordena por la hora elegida y respeta el orden de llegada en la misma hora, sin tocar el original", () => {
    const lista = [r({ id: "c", hora: "21:37" }), r({ id: "a", hora: "20:00" }), r({ id: "b", hora: "20:00" }), r({ id: "d", hora: "22:00" })];
    expect(ordenarPorHora(lista).map((x) => x.id)).toEqual(["a", "b", "c", "d"]);
    expect(lista.map((x) => x.id)).toEqual(["c", "a", "b", "d"]);
  });
});

describe("porcentajeOcupado", () => {
  it("redondea y topa en 100", () => {
    expect(porcentajeOcupado(10, 40)).toBe(25);
    expect(porcentajeOcupado(50, 40)).toBe(100);
    expect(porcentajeOcupado(1, 0)).toBe(0);
  });
});

describe("accionesDe", () => {
  const antes = Date.parse("2026-11-19T19:00:00-03:00");
  const despues = Date.parse("2026-11-19T20:05:00-03:00");
  it("confirmada antes de la hora elegida: llegada y cancelar, no 'no presentada'", () => {
    expect(accionesDe(r({}), antes)).toEqual(["llegada", "cancelar"]);
  });
  it("confirmada con la hora elegida cumplida: también 'no presentada'", () => {
    expect(accionesDe(r({}), despues)).toEqual(["llegada", "noPresentada", "cancelar"]);
    expect(accionesDe(r({}), r({}).inicioEn)).toContain("noPresentada");
  });
  it("pendiente solo se cancela (S8)", () => {
    expect(accionesDe(r({ estado: "pendiente" }), despues)).toEqual(["cancelar"]);
  });
  it("los estados finales no tienen acciones", () => {
    for (const estado of ["finalizada", "cancelada", "no_presentada", "rechazada"]) {
      expect(accionesDe(r({ estado }), despues)).toEqual([]);
    }
  });
});
