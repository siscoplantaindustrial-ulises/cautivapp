import { describe, expect, it } from "vitest";
import { ajustarComensales } from "./comensales";

describe("pago-por-items S12: ajustar comensales", () => {
  it("suma y resta de a uno", () => {
    expect(ajustarComensales(2, 1)).toBe(3);
    expect(ajustarComensales(2, -1)).toBe(1);
  });
  it("no baja de 1 ni sube de 50", () => {
    expect(ajustarComensales(1, -1)).toBe(1);
    expect(ajustarComensales(50, 1)).toBe(50);
  });
});
