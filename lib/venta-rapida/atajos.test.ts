import { describe, expect, it } from "vitest";
import { leerAtajo } from "./atajos";
import { cantidadesPorProducto, tarjetasAtajos } from "./resumen";

describe("S12: formulario de atajos", () => {
  it("convierte pesos a centavos y recorta el nombre", () => {
    expect(leerAtajo("  Fernet 2x1 ", "$ 15.000")).toEqual({ ok: true, nombre: "Fernet 2x1", precio: 1500000 });
    expect(leerAtajo("Gin", "1500,50")).toEqual({ ok: true, nombre: "Gin", precio: 150050 });
  });
  it("marca el campo inválido", () => {
    expect(leerAtajo("   ", "100")).toEqual({ ok: false, campo: "nombre" });
    expect(leerAtajo("x".repeat(101), "100")).toEqual({ ok: false, campo: "nombre" });
    for (const p of ["", "abc", "0", "-5", "1,234", "99999999999"]) expect(leerAtajo("A", p)).toEqual({ ok: false, campo: "precio" });
  });
});

describe("S12: atajos en la grilla", () => {
  it("las tarjetas de atajo llevan la categoría Atajos y el marcador atajo", () => {
    expect(tarjetasAtajos([{ _id: "x", nombre: "Fernet 2x1", precio: 1500000 }], "Atajos")).toEqual([
      { _id: "x", nombre: "Fernet 2x1", precio: 1500000, fotoUrl: null, disponible: true, categoria: "Atajos", tono: 0, atajo: true },
    ]);
  });
  it("cuenta unidades por producto o por atajo", () => {
    expect(cantidadesPorProducto([{ productId: "a", cantidad: 1 }, { atajoId: "x", cantidad: 2 }])).toEqual({ a: 1, x: 2 });
  });
});
