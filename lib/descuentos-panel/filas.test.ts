import { describe, expect, it } from "vitest";
import { etiquetaObjetivo, etiquetaValor, puedeAprobar } from "./filas";

describe("filas de pendientes", () => {
  it("valor: porcentaje o pesos", () => {
    expect(etiquetaValor("porcentaje", 15)).toBe("15 %");
    expect(etiquetaValor("porcentaje", 12.5)).toBe("12,5 %");
    expect(etiquetaValor("monto", 150000)).toBe("$ 1.500");
  });
  it("objetivo: cuenta entera o ítem", () => {
    expect(etiquetaObjetivo("sesion", null)).toBe("Toda la cuenta");
    expect(etiquetaObjetivo("item", "Empanadas")).toBe("Empanadas");
    expect(etiquetaObjetivo("item", null)).toBe("Un ítem");
  });
  it("solo se aprueba si no hay conflicto", () => {
    expect(puedeAprobar({ aprobable: true })).toBe(true);
    expect(puedeAprobar({ aprobable: false })).toBe(false);
  });
});
