import { describe, expect, it } from "vitest";
import { PATRONES, codificarCode128, modulosCode128 } from "./code128";

describe("Code128 encoder", () => {
  it("has 107 well-formed, distinct patterns (11 modules, even bar width; stop is 13)", () => {
    expect(PATRONES).toHaveLength(107);
    expect(new Set(PATRONES).size).toBe(107);
    PATRONES.slice(0, 106).forEach((p) => {
      expect(p).toMatch(/^[1-4]{6}$/);
      const d = [...p].map(Number);
      expect(d.reduce((a, b) => a + b, 0)).toBe(11);
      expect((d[0] + d[2] + d[4]) % 2).toBe(0);
    });
    expect(PATRONES[106]).toBe("2331112");
  });

  it("encodes an even digit string in set C with the known checksum", () => {
    // 105 + 0*1 + 1*2 + 23*3 = 176 -> 176 % 103 = 73
    const r = codificarCode128("000123");
    expect(r.valores).toEqual([105, 0, 1, 23, 73]);
    expect(r.patron).toBe(["211232", "212222", "222122", "312131", PATRONES[73], "2331112"].join(""));
  });

  it("encodes other text in set B (value = char code - 32)", () => {
    // "A1" -> 65-32=33, 49-32=17; 104 + 33*1 + 17*2 = 171 -> 68
    expect(codificarCode128("A1").valores).toEqual([104, 33, 17, 68]);
    // odd digit count falls back to set B
    expect(codificarCode128("123").valores[0]).toBe(104);
  });

  it("the modules alternate bar/space starting with a bar and total 11 per symbol + 13 for the stop", () => {
    const m = modulosCode128("000123");
    expect(m.length).toBe(5 * 11 + 13);
    expect(m.startsWith("1")).toBe(true);
    expect(m.endsWith("1")).toBe(true);
  });

  it("rejects characters outside printable ASCII and empty input", () => {
    expect(() => codificarCode128("")).toThrow();
    expect(() => codificarCode128("ñ")).toThrow();
  });
});
