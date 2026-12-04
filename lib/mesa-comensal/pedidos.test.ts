import { describe, expect, it } from "vitest";
import { TODOS, conjuntoTrasToque, elegidasDeItem } from "./pedidos";

describe("S2 S3: selector de «Pedidos» (De todos + nombres)", () => {
  it("tocar un nombre lo suma si no está y lo saca si está, sin tocar a los demás", () => {
    expect(conjuntoTrasToque([], "p1")).toEqual(["p1"]);
    expect(conjuntoTrasToque(["p1"], "p2")).toEqual(["p1", "p2"]);
    expect(conjuntoTrasToque(["p1", "p2"], "p1")).toEqual(["p2"]);
  });
  it("sacar al último nombre deja el ítem de todos", () => {
    expect(conjuntoTrasToque(["p1"], "p1")).toEqual([]);
  });
  it("«De todos» vacía el conjunto, esté como esté", () => {
    expect(conjuntoTrasToque(["p1", "p2"], TODOS)).toEqual([]);
    expect(conjuntoTrasToque([], TODOS)).toEqual([]);
  });
  it("«De todos» figura elegido solo con el conjunto vacío; los nombres, si están incluidos", () => {
    expect(elegidasDeItem([])).toEqual([TODOS]);
    expect(elegidasDeItem(["p1", "p2"])).toEqual(["p1", "p2"]);
  });
  it("no muta el conjunto recibido", () => {
    const a = ["p1"];
    conjuntoTrasToque(a, "p2");
    expect(a).toEqual(["p1"]);
  });
});
