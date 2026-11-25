import { describe, expect, it } from "vitest";
import { etiquetaContador, textoContador } from "./contador";

describe("textoContador", () => {
  it("shows nothing for 0, no data or garbage", () => {
    expect(textoContador(0)).toBeNull();
    expect(textoContador(undefined)).toBeNull();
    expect(textoContador(-2)).toBeNull();
    expect(textoContador(Number.NaN)).toBeNull();
  });
  it("shows the number up to 9 and 9+ above", () => {
    expect(textoContador(1)).toBe("1");
    expect(textoContador(9)).toBe("9");
    expect(textoContador(10)).toBe("9+");
    expect(textoContador(250)).toBe("9+");
  });
});

describe("etiquetaContador", () => {
  it("keeps the real count in the accessible label", () => {
    expect(etiquetaContador(2, "{n} para revisar")).toBe("2 para revisar");
    expect(etiquetaContador(12, "{n} para revisar")).toBe("12 para revisar");
  });
});
