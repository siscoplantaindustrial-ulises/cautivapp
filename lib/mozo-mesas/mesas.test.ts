import { describe, expect, it } from "vitest";
import { agruparPorSector, esSaldoPendiente, hace, mesasConPedidos, tiempoAbierta, MENSAJE_SALDO_PENDIENTE } from "./mesas";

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

describe("hace", () => {
  it("prefija 'hace' al tiempo transcurrido", () => {
    expect(hace(0, 30_000)).toBe("hace menos de 1 min");
    expect(hace(0, 3 * 60_000)).toBe("hace 3 min");
  });
});

const conSesion = (numero: number, pendientes: number | null, sector: string | null = null) => ({
  _id: `m${numero}`,
  numero,
  sector,
  sesion: pendientes === null ? null : { pendientes },
});

describe("mesasConPedidos", () => {
  it("devuelve solo las mesas con pedidos pendientes, por número", () => {
    const r = mesasConPedidos([conSesion(4, 1), conSesion(1, 0), conSesion(2, null), conSesion(3, 2)]);
    expect(r.map((m) => m.numero)).toEqual([3, 4]);
  });
});

describe("agruparPorSector con pedidos", () => {
  it("dentro de cada sector pone primero las mesas con pedidos pendientes", () => {
    const g = agruparPorSector([conSesion(1, 0, "A"), conSesion(2, 3, "A"), conSesion(3, null, "A"), conSesion(4, 1, "A")], "x");
    expect(g[0].mesas.map((m) => m.numero)).toEqual([2, 4, 1, 3]);
  });
});
