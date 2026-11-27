import { describe, expect, it } from "vitest";
import { accionesDe, agruparPorFranja, hoyDelBar, moverDia, porcentajeOcupado, type ReservaVista } from "./agenda";

const r = (over: Partial<ReservaVista>): ReservaVista => ({
  id: "r1",
  hora: "20:00",
  inicioEn: Date.parse("2026-11-19T20:00:00-03:00"),
  personas: 4,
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

describe("agruparPorFranja", () => {
  it("una fila por franja, con ocupación y reservas por hora; las franjas sin reservas se muestran", () => {
    const g = agruparPorFranja(
      [
        { hora: "20:00", cupo: 40, ocupadas: 10 },
        { hora: "21:30", cupo: 40, ocupadas: 0 },
      ],
      [r({ id: "a" }), r({ id: "b", hora: "20:00", personas: 6 })],
    );
    expect(g.map((x) => [x.hora, x.cupo, x.ocupadas, x.libre, x.reservas.map((y) => y.id)])).toEqual([
      ["20:00", 40, 10, 30, ["a", "b"]],
      ["21:30", 40, 0, 40, []],
    ]);
  });
  it("una reserva en una hora que ya no es franja va en su propio grupo, sin cupo", () => {
    const g = agruparPorFranja([{ hora: "20:00", cupo: 40, ocupadas: 0 }], [r({ id: "x", hora: "19:00" })]);
    expect(g.map((x) => [x.hora, x.cupo, x.libre])).toEqual([
      ["19:00", null, null],
      ["20:00", 40, 40],
    ]);
  });
  it("lugares libres nunca bajan de cero", () => {
    expect(agruparPorFranja([{ hora: "20:00", cupo: 4, ocupadas: 6 }], [])[0].libre).toBe(0);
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
  it("confirmada antes de la franja: llegada y cancelar, no 'no presentada'", () => {
    expect(accionesDe(r({}), antes)).toEqual(["llegada", "cancelar"]);
  });
  it("confirmada con la franja empezada: también 'no presentada'", () => {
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
