import { describe, expect, it } from "vitest";
import { agruparPorSector, parsearNumeros, urlDeMesa } from "./salon";

describe("parsearNumeros", () => {
  it("acepta un número", () => expect(parsearNumeros("5")).toEqual({ ok: true, numeros: [5] }));
  it("acepta un rango", () => {
    const r = parsearNumeros("1-15");
    expect(r.ok && r.numeros).toEqual(Array.from({ length: 15 }, (_, i) => i + 1));
  });
  it("acepta listas y espacios", () => expect(parsearNumeros(" 1, 3 , 5-6 ")).toEqual({ ok: true, numeros: [1, 3, 5, 6] }));
  it("quita repetidos", () => expect(parsearNumeros("1-3,2")).toEqual({ ok: true, numeros: [1, 2, 3] }));
  it.each(["", "  ", "abc", "0", "1000", "5-3", "1-", "-4", "1.5", "1-2-3"])("rechaza %j", (t) => {
    const r = parsearNumeros(t);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.length).toBeGreaterThan(0);
  });
  it("rechaza rangos enormes", () => expect(parsearNumeros("1-500").ok).toBe(false));
});

describe("urlDeMesa", () => {
  it("usa el qrId y no el número", () => expect(urlDeMesa("https://x.com", "abc123")).toBe("https://x.com/m/abc123"));
});

describe("agruparPorSector", () => {
  const m = (numero: number, sector: string | null) => ({ numero, sector });
  it("agrupa, ordena por número y deja 'sin sector' al final", () => {
    const g = agruparPorSector([m(3, null), m(2, "Patio"), m(1, "Patio"), m(4, "Barra")]);
    expect(g.map((x) => [x.sector, x.mesas.map((y) => y.numero)])).toEqual([
      ["Barra", [4]],
      ["Patio", [1, 2]],
      [null, [3]],
    ]);
  });
});
