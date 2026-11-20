import { describe, expect, it } from "vitest";
import { buscarProductos, categoriasConResultados } from "./buscar";

const productos = [
  { _id: "1", nombre: "Milanesa Napolitana", categoryId: "a" },
  { _id: "2", nombre: "Ñoquis", categoryId: "b" },
  { _id: "3", nombre: "Cerveza IPA", categoryId: "c" },
  { _id: "4", nombre: "Milanesa de pollo", categoryId: "a" },
];

describe("buscarProductos", () => {
  it("returns everything for an empty or blank query", () => {
    expect(buscarProductos(productos, "")).toEqual(productos);
    expect(buscarProductos(productos, "   ")).toEqual(productos);
  });
  it("ignores case and accents in both directions", () => {
    expect(buscarProductos(productos, "NAPOLITANA").map((p) => p._id)).toEqual(["1"]);
    expect(buscarProductos(productos, "noquis").map((p) => p._id)).toEqual(["2"]);
    expect(buscarProductos(productos, "ñoqüis").map((p) => p._id)).toEqual(["2"]);
    expect(buscarProductos([{ _id: "x", nombre: "Café", categoryId: "a" }], "cafe")).toHaveLength(1);
  });
  it("matches substrings and trims the query", () => {
    expect(buscarProductos(productos, "  milan ").map((p) => p._id)).toEqual(["1", "4"]);
  });
  it("returns nothing when no name matches", () => {
    expect(buscarProductos(productos, "sushi")).toEqual([]);
  });
});

describe("categoriasConResultados", () => {
  it("keeps only categories with a match, in original order", () => {
    const categorias = [{ _id: "a" }, { _id: "b" }, { _id: "c" }];
    expect(categoriasConResultados(categorias, buscarProductos(productos, "milanesa")).map((c) => c._id)).toEqual(["a"]);
    expect(categoriasConResultados(categorias, [])).toEqual([]);
  });
});
