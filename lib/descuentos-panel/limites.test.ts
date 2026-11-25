import { describe, expect, it } from "vitest";
import { convertirLimites, filasDeLimites } from "./limites";

const roles = [
  { rol: "mozo", nombre: "Mozo", porcentajeMax: 10, montoMax: 500000 },
  { rol: "encargado", nombre: "Encargado", porcentajeMax: null, montoMax: 150050 },
  { rol: "cocina", nombre: "Cocina", porcentajeMax: null, montoMax: null },
];

describe("filasDeLimites", () => {
  it("precarga texto: porcentaje, pesos y vacío si no hay límite", () => {
    expect(filasDeLimites(roles)).toEqual([
      { rol: "mozo", nombre: "Mozo", porcentaje: "10", monto: "5000" },
      { rol: "encargado", nombre: "Encargado", porcentaje: "", monto: "1500,50" },
      { rol: "cocina", nombre: "Cocina", porcentaje: "", monto: "" },
    ]);
  });
});

describe("convertirLimites", () => {
  const filas = filasDeLimites(roles);
  it("convierte y omite los roles sin tope", () => {
    expect(convertirLimites(true, filas)).toEqual({
      ok: true,
      valor: {
        activo: true,
        roles: [
          { rol: "mozo", porcentajeMax: 10, montoMax: 500000 },
          { rol: "encargado", montoMax: 150050 },
        ],
      },
    });
  });
  it("apagado también se guarda con los topes", () => {
    const r = convertirLimites(false, filas);
    expect(r.ok && r.valor.activo).toBe(false);
  });
  it("rechaza porcentajes fuera de 1–100 o inválidos, nombrando el rol", () => {
    for (const p of ["0", "101", "abc", "-5", "10,555"]) {
      const r = convertirLimites(true, [{ rol: "mozo", nombre: "Mozo", porcentaje: p, monto: "" }]);
      expect(r).toEqual({ ok: false, mensaje: "Mozo: el porcentaje máximo va de 1 a 100." });
    }
  });
  it("acepta porcentaje con coma y 100", () => {
    const r = convertirLimites(true, [{ rol: "mozo", nombre: "Mozo", porcentaje: "12,5", monto: "" }]);
    expect(r).toEqual({ ok: true, valor: { activo: true, roles: [{ rol: "mozo", porcentajeMax: 12.5 }] } });
    expect(convertirLimites(true, [{ rol: "mozo", nombre: "Mozo", porcentaje: "100", monto: "" }]).ok).toBe(true);
  });
  it("rechaza montos en cero o inválidos", () => {
    for (const m of ["0", "x", "-3"]) {
      const r = convertirLimites(true, [{ rol: "mozo", nombre: "Mozo", porcentaje: "", monto: m }]);
      expect(r).toEqual({ ok: false, mensaje: "Mozo: el monto máximo tiene que ser mayor a cero." });
    }
  });
});
