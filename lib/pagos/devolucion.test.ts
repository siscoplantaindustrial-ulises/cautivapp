import { describe, expect, it } from "vitest";
import { montoDeDevolucion, restanteDeDevolucion } from "./devolucion";

describe("S7: monto de una devolución en el panel", () => {
  it("el restante es lo cobrado menos lo devuelto o reservado", () => {
    expect(restanteDeDevolucion({ monto: 10000, devuelto: 4000 })).toBe(6000);
    expect(restanteDeDevolucion({ monto: 10000, devuelto: 10000 })).toBe(0);
  });

  it("pesos a centavos enteros, hasta el restante", () => {
    expect(montoDeDevolucion("60", 6000)).toBe(6000);
    expect(montoDeDevolucion("12,50", 6000)).toBe(1250);
    expect(montoDeDevolucion("$ 1.000", 200000)).toBe(100000);
  });

  it("rechaza vacío, cero, texto, más de dos decimales y lo que supera el restante", () => {
    for (const t of ["", "0", "abc", "1,234", "60,01", "-5"]) expect(montoDeDevolucion(t, 6000), t).toBeNull();
  });
});
