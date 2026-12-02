import { describe, expect, it } from "vitest";
import {
  CANTIDAD_MAX,
  NOTAS_MAX,
  agregar,
  cambiarCantidad,
  cantidadTotal,
  lineasNoDisponibles,
  normalizarNotas,
  largoNotas,
  recortarNotas,
  quitar,
  totalCarrito,
  type Linea,
} from "./carrito";

const base = { productId: "p1", nombre: "Hamburguesa", opciones: ["o1", "o2"], variantes: ["Punto: Jugoso"], precioUnitario: 1000, notas: "", cantidad: 1 };

describe("S2: pure cart logic", () => {
  it("adds a line and merges the same product, options and notes", () => {
    let c = agregar([], base);
    c = agregar(c, { ...base, opciones: ["o2", "o1"], cantidad: 2 });
    expect(c).toHaveLength(1);
    expect(c[0]!.cantidad).toBe(3);
  });

  it("keeps different options or notes as separate lines", () => {
    let c = agregar([], base);
    c = agregar(c, { ...base, opciones: ["o1"] });
    c = agregar(c, { ...base, notas: "sin sal" });
    expect(c).toHaveLength(3);
  });

  it("caps the quantity at the server maximum", () => {
    const c = agregar(agregar([], { ...base, cantidad: 90 }), { ...base, cantidad: 90 });
    expect(c[0]!.cantidad).toBe(CANTIDAD_MAX);
    expect(CANTIDAD_MAX).toBe(99);
  });

  it("edits the quantity (clamped) and removes at zero", () => {
    const c = agregar([], base);
    const id = c[0]!.id;
    expect(cambiarCantidad(c, id, 4)[0]!.cantidad).toBe(4);
    expect(cambiarCantidad(c, id, 500)[0]!.cantidad).toBe(99);
    expect(cambiarCantidad(c, id, 0)).toEqual([]);
  });

  it("removes a line by id and leaves the rest", () => {
    let c = agregar([], base);
    c = agregar(c, { ...base, productId: "p2" });
    expect(quitar(c, c[0]!.id).map((l) => l.productId)).toEqual(["p2"]);
  });

  it("totals the cart and counts units", () => {
    let c = agregar([], { ...base, cantidad: 2 });
    c = agregar(c, { ...base, productId: "p2", precioUnitario: 500 });
    expect(totalCarrito(c)).toBe(2500);
    expect(cantidadTotal(c)).toBe(3);
  });

  it("notes are trimmed, empty becomes empty and the limit is 140", () => {
    expect(normalizarNotas("  sin sal ")).toBe("sin sal");
    expect(normalizarNotas("x".repeat(200))).toHaveLength(NOTAS_MAX);
    expect(NOTAS_MAX).toBe(140);
  });

  it("notes count visible characters: 140 emoji are kept whole, 141 are cut to 140", () => {
    expect(normalizarNotas("😀".repeat(140))).toBe("😀".repeat(140));
    expect(normalizarNotas("😀".repeat(141))).toBe("😀".repeat(140));
    expect(largoNotas("😀".repeat(150))).toBe(150);
    expect(recortarNotas("😀".repeat(150))).toBe("😀".repeat(140));
    expect(recortarNotas("hola")).toBe("hola");
  });

  it("S13: flags lines whose product is gone or sold out in the live carta", () => {
    let c = agregar([], base);
    c = agregar(c, { ...base, productId: "p2" });
    c = agregar(c, { ...base, productId: "p3" });
    const vivo = new Map([["p1", true], ["p2", false]]);
    expect(lineasNoDisponibles(c, vivo).map((l: Linea) => l.productId)).toEqual(["p2", "p3"]);
  });
});
