import { describe, expect, it } from "vitest";
import { FRECUENTES_MAX, leerUsos, masCargados, sumarUsos } from "./frecuentes";

const p = (_id: string, disponible = true) => ({ _id, disponible });

describe("frecuentes del mozo", () => {
  it("reads damaged storage as empty and drops invalid counts", () => {
    for (const raw of [null, "", "{", "[]", "null", "3"]) expect(leerUsos(raw)).toEqual({});
    expect(leerUsos('{"a":2,"b":"x","c":-1}')).toEqual({ a: 2 });
  });
  it("adds the units of each product without touching the input", () => {
    const usos = { a: 1 };
    expect(sumarUsos(usos, [{ productId: "a", cantidad: 2 }, { productId: "b", cantidad: 1 }, { productId: "b", cantidad: 1 }])).toEqual({ a: 3, b: 2 });
    expect(usos).toEqual({ a: 1 });
  });
  it("halves the counts past the cap, so recent sales weigh more", () => {
    expect(sumarUsos({ a: 599, b: 1 }, [{ productId: "c", cantidad: 4 }])).toEqual({ a: 299, c: 2 });
  });
  it("orders by use and leaves out what is sold out, unknown or never sent", () => {
    const usos = { a: 1, b: 9, c: 5, d: 20, borrado: 50 };
    expect(masCargados([p("a"), p("b"), p("c"), p("d", false), p("e")], usos).map((x) => x._id)).toEqual(["b", "c", "a"]);
  });
  it("shows nothing with fewer than 3 and never more than the maximum", () => {
    expect(masCargados([p("a"), p("b")], { a: 1, b: 1 })).toEqual([]);
    const muchos = Array.from({ length: 20 }, (_, i) => p(`x${i}`));
    expect(masCargados(muchos, Object.fromEntries(muchos.map((x) => [x._id, 1])))).toHaveLength(FRECUENTES_MAX);
  });
});
