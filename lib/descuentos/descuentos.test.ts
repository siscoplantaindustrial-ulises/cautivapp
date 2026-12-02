import { describe, expect, it } from "vitest";
import { avisoDeResultado, puedeAnularDescuentos, puedeDescontar, puedeDescontarItem, textoValor, validarDescuento } from "./descuentos";

const ok = { motivo: "Familia", autorizadoPor: "u1" };

describe("validarDescuento (S7)", () => {
  it("accepts a percentage from 1 to 100, with decimal comma", () => {
    expect(validarDescuento({ tipo: "porcentaje", valor: "15", ...ok })).toEqual({ ok: true, valor: 15 });
    expect(validarDescuento({ tipo: "porcentaje", valor: "1", ...ok })).toEqual({ ok: true, valor: 1 });
    expect(validarDescuento({ tipo: "porcentaje", valor: "100", ...ok })).toEqual({ ok: true, valor: 100 });
    expect(validarDescuento({ tipo: "porcentaje", valor: "12,5", ...ok })).toEqual({ ok: true, valor: 12.5 });
  });
  it("rejects a percentage out of 1–100 or not a number", () => {
    for (const valor of ["0", "0,5", "101", "-3", "", "abc"]) {
      expect(validarDescuento({ tipo: "porcentaje", valor, ...ok })).toEqual({ ok: false, errores: { valor: "porcentaje" } });
    }
  });
  it("turns pesos into whole cents for a monto", () => {
    expect(validarDescuento({ tipo: "monto", valor: "1500", ...ok })).toEqual({ ok: true, valor: 150000 });
    expect(validarDescuento({ tipo: "monto", valor: "1.500,50", ...ok })).toEqual({ ok: true, valor: 150050 });
  });
  it("rejects a monto that is zero, negative or not a number", () => {
    for (const valor of ["0", "-5", "", "x"]) {
      expect(validarDescuento({ tipo: "monto", valor, ...ok })).toEqual({ ok: false, errores: { valor: "monto" } });
    }
  });
  it("requires motivo (trimmed) and authorizer", () => {
    expect(validarDescuento({ tipo: "porcentaje", valor: "10", motivo: "   ", autorizadoPor: "" })).toEqual({
      ok: false,
      errores: { motivo: "motivo", autorizadoPor: "autorizador" },
    });
  });
  it("rejects a motivo over 500 characters", () => {
    expect(validarDescuento({ tipo: "porcentaje", valor: "10", motivo: "x".repeat(501), autorizadoPor: "u1" })).toEqual({
      ok: false,
      errores: { motivo: "motivo" },
    });
  });
});

describe("gating", () => {
  it("needs discounts.apply", () => {
    expect(puedeDescontar(["discounts.apply"])).toBe(true);
    expect(puedeDescontar(["orders.cancel"])).toBe(false);
    expect(puedeAnularDescuentos(["discounts.apply"])).toBe(true);
  });
  it("hides the item action on voided or paid items", () => {
    expect(puedeDescontarItem(["discounts.apply"], { anulado: false })).toBe(true);
    expect(puedeDescontarItem(["discounts.apply"], { anulado: true })).toBe(false);
    expect(puedeDescontarItem(["discounts.apply"], { anulado: false, pagado: true })).toBe(false);
    expect(puedeDescontarItem([], { anulado: false })).toBe(false);
  });
});

describe("textoValor / avisoDeResultado", () => {
  it("formats a percentage or a monto", () => {
    expect(textoValor("porcentaje", 15)).toBe("15 %");
    expect(textoValor("porcentaje", 12.5)).toBe("12,5 %");
    expect(textoValor("monto", 150000)).toMatch(/1\.500/);
  });
  it("tells pending from applied from the list, and nothing when not listed yet", () => {
    const lista = [
      { _id: "a", estado: "pendiente_aprobacion" },
      { _id: "b", estado: "aplicado" },
    ];
    expect(avisoDeResultado(lista, "a")).toBe("pendiente");
    expect(avisoDeResultado(lista, "b")).toBe("aplicado");
    expect(avisoDeResultado(lista, "c")).toBeNull();
    expect(avisoDeResultado(lista, null)).toBeNull();
  });
});
