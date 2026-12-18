import { describe, expect, it } from "vitest";
import { textosVentaRapida as t } from "@/bars/la-cautiva/textos-venta-rapida";
import { anuncioSuma, cantidadesPorProducto, productosVisibles, rellenar, soloCategorias, textoItems } from "./resumen";

const p = (id: string, nombre: string, precio: number, disponible = true) => ({ _id: id, nombre, precio, fotoUrl: null, disponible });
const carta = [
  { categoryId: "c1", nombre: "Cafetería", productos: [p("a", "Café", 220000), p("b", "Medialuna", 90000)] },
  { categoryId: "c2", nombre: "Bebidas", productos: [p("c", "Agua", 150000, false)] },
];

describe("resumen de venta rápida", () => {
  it("rellena los textos", () => {
    expect(rellenar("{n} × {precio}", { n: 2, precio: "$ 10" })).toBe("2 × $ 10");
  });
  it("pluraliza los ítems", () => {
    expect(textoItems(1, t.items)).toBe("1 ítem");
    expect(textoItems(0, t.items)).toBe("0 ítems");
    expect(textoItems(3, t.items)).toBe("3 ítems");
  });
  it("sin categoría elegida muestra toda la carta en orden, con su categoría y tono", () => {
    const v = productosVisibles(carta, null);
    expect(v.map((x) => [x._id, x.categoria, x.tono])).toEqual([["a", "Cafetería", 0], ["b", "Cafetería", 0], ["c", "Bebidas", 1]]);
  });
  it("con categoría elegida solo muestra esa", () => {
    expect(productosVisibles(carta, "c2").map((x) => x._id)).toEqual(["c"]);
    expect(productosVisibles(carta, "no-existe")).toEqual([]);
  });
  it("deja solo las categorías permitidas, sin distinguir tildes ni mayúsculas, en el orden de la carta", () => {
    expect(soloCategorias(carta, ["bebidás"]).map((c) => c.categoryId)).toEqual(["c2"]);
    expect(soloCategorias(carta, ["Bebidas", "Cafetería"]).map((c) => c.categoryId)).toEqual(["c1", "c2"]);
    expect(soloCategorias(carta, [])).toEqual([]);
  });
  it("cuenta unidades por producto", () => {
    expect(cantidadesPorProducto([{ productId: "a", cantidad: 2 }, { productId: "c", cantidad: 1 }])).toEqual({ a: 2, c: 1 });
  });
  it("el anuncio incluye lo sumado y el total con la unidad nueva", () => {
    expect(anuncioSuma(t.anuncios, t.items, { nombre: "Café", precio: 220000 }, { total: 90000, cantidadItems: 1 })).toBe(
      "Sumaste Café, $ 2.200. Total $ 3.100, 2 ítems.",
    );
  });
});
