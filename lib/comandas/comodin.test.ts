import { describe, expect, it } from "vitest";
import { validarComodin } from "./comodin";

describe("validarComodin", () => {
  it("recorta la descripción y pasa los pesos a centavos", () => {
    expect(validarComodin({ descripcion: "  Préstamo  del asador ", monto: "15.000" })).toEqual({ ok: true, descripcion: "Préstamo del asador", monto: 1500000 });
    expect(validarComodin({ descripcion: "Hielo", monto: "1.500,50" })).toEqual({ ok: true, descripcion: "Hielo", monto: 150050 });
  });
  it("marca cada campo que falta o no sirve", () => {
    expect(validarComodin({ descripcion: " ", monto: "" })).toEqual({ ok: false, errores: { descripcion: true, monto: true } });
    expect(validarComodin({ descripcion: "x".repeat(61), monto: "100" })).toEqual({ ok: false, errores: { descripcion: true } });
    for (const monto of ["0", "-5", "abc"]) expect(validarComodin({ descripcion: "Asador", monto })).toEqual({ ok: false, errores: { monto: true } });
  });
});
