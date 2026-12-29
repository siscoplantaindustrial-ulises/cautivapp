import { describe, expect, it } from "vitest";
import { agruparPorSector, esSaldoPendiente, filtrarMesas, FILTROS_MESAS, tiempoAbierta, MENSAJE_SALDO_PENDIENTE } from "./mesas";

const mesa = (numero: number, sector: string | null) => ({ _id: `m${numero}`, numero, sector, sesion: null });

describe("agruparPorSector", () => {
  it("agrupa por sector, ordena por número y deja las mesas sin sector al final", () => {
    const grupos = agruparPorSector([mesa(5, null), mesa(3, "Terraza"), mesa(1, "Salón"), mesa(2, "Terraza")], "Sin sector");
    expect(grupos.map((g) => [g.nombre, g.mesas.map((m) => m.numero)])).toEqual([
      ["Salón", [1]],
      ["Terraza", [2, 3]],
      ["Sin sector", [5]],
    ]);
  });
  it("sin mesas sin sector no hay grupo extra y sin mesas no hay grupos", () => {
    expect(agruparPorSector([mesa(1, "A")], "x").map((g) => g.nombre)).toEqual(["A"]);
    expect(agruparPorSector([], "x")).toEqual([]);
  });
});

describe("filtrarMesas", () => {
  const con = (numero: number, sesion: { listos: number; llamadosMotivos: unknown[] } | null) => ({ numero, sesion });
  const mesas = [
    con(1, null),
    con(2, { listos: 0, llamadosMotivos: [] }),
    con(3, { listos: 1, llamadosMotivos: [] }),
    con(4, { listos: 2, llamadosMotivos: [] }),
    con(5, { listos: 0, llamadosMotivos: [{}] }),
  ];
  it("cada filtro deja las mesas que le tocan, en el mismo orden", () => {
    expect(Object.fromEntries(FILTROS_MESAS.map((f) => [f, filtrarMesas(mesas, f).map((m) => m.numero)]))).toEqual({
      todas: [1, 2, 3, 4, 5],
      avisos: [3, 4, 5],
      ocupadas: [2, 3, 4, 5],
      libres: [1],
    });
  });
});

describe("tiempoAbierta", () => {
  it("formatea minutos y horas", () => {
    expect(tiempoAbierta(0, 30_000)).toBe("menos de 1 min");
    expect(tiempoAbierta(0, 5 * 60_000)).toBe("5 min");
    expect(tiempoAbierta(0, 60 * 60_000)).toBe("1 h");
    expect(tiempoAbierta(0, 135 * 60_000)).toBe("2 h 15 min");
    expect(tiempoAbierta(1000, 0)).toBe("menos de 1 min");
  });
});

describe("esSaldoPendiente", () => {
  it("reconoce el mensaje R10", () => {
    expect(esSaldoPendiente(MENSAJE_SALDO_PENDIENTE)).toBe(true);
    expect(esSaldoPendiente("otro error")).toBe(false);
  });
});
