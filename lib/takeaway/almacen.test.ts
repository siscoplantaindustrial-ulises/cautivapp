import { describe, expect, it } from "vitest";
import { TOKENS_MAX, guardarToken, leerCarrito, leerTokens, escribirCarrito } from "./almacen";

const linea = { id: "a", productId: "p1", nombre: "X", opciones: [], variantes: [], precioUnitario: 100, notas: "", cantidad: 2 };

describe("S2/S6: browser storage helpers", () => {
  it("round-trips the cart", () => {
    expect(leerCarrito(escribirCarrito([linea]))).toEqual([linea]);
  });

  it("ignores corrupt or malformed cart data", () => {
    expect(leerCarrito(null)).toEqual([]);
    expect(leerCarrito("{no")).toEqual([]);
    expect(leerCarrito(JSON.stringify({ a: 1 }))).toEqual([]);
    expect(leerCarrito(JSON.stringify([{ ...linea, cantidad: "2" }, linea]))).toEqual([linea]);
  });

  it("saves the last 10 tokens, newest first, without duplicates", () => {
    let raw: string | null = null;
    for (let i = 0; i < 12; i++) raw = guardarToken(raw, `t${i}`);
    const t = leerTokens(raw);
    expect(t).toHaveLength(TOKENS_MAX);
    expect(t[0]).toBe("t11");
    expect(leerTokens(guardarToken(raw, "t5"))[0]).toBe("t5");
    expect(new Set(leerTokens(guardarToken(raw, "t5"))).size).toBe(TOKENS_MAX);
  });

  it("ignores corrupt token data", () => {
    expect(leerTokens("zzz")).toEqual([]);
    expect(leerTokens(JSON.stringify([1, "a"]))).toEqual(["a"]);
  });
});
