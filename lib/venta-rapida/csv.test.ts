import { describe, expect, it } from "vitest";
import { textosVentaRapida as t } from "@/bars/la-cautiva/textos-venta-rapida";
import { celdaSegura, construirCsv, pesosCsv } from "./csv";
import type { DatosListado } from "./listado";

const datos = (nombres: string[]): DatosListado => ({
  abiertoEn: 0,
  cerradoEn: 1,
  abiertoPor: null,
  cerradoPor: null,
  lineas: nombres.map((nombre) => ({ nombre, cantidad: 2, precioUnitario: 150050, subtotal: 300100 })),
  total: 300100 * nombres.length,
  cantidadItems: 2 * nombres.length,
});
const filas = (csv: string) => csv.replace(/^\uFEFF/, "").split("\r\n");

describe("S8: CSV del listado", () => {
  it("arranca con BOM UTF-8 y separa con ;", () => {
    const csv = construirCsv(datos(["Café"]), t.listado);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(filas(csv)[0]).toBe("Producto;Cant.;Precio unit.;Subtotal");
  });
  it("importes en pesos con coma decimal y dos decimales, sin miles", () => {
    expect(pesosCsv(150050)).toBe("1500,50");
    expect(pesosCsv(90000)).toBe("900,00");
    expect(pesosCsv(5)).toBe("0,05");
    expect(pesosCsv(-250)).toBe("-2,50");
  });
  it("una fila por línea, y al final ítems y total", () => {
    const f = filas(construirCsv(datos(["Café", "Medialuna"]), t.listado));
    expect(f.slice(1)).toEqual([
      "Café;2;1500,50;3001,00",
      "Medialuna;2;1500,50;3001,00",
      "Ítems vendidos;4;;",
      "Total vendido;;;6002,00",
      "",
    ]);
  });
  it("escapa ; comillas y saltos de línea en el nombre", () => {
    const f = construirCsv(datos(['Té; "negro"\ncon leche']), t.listado);
    expect(f).toContain('"Té; ""negro""\ncon leche";2;1500,50;3001,00');
    const solo = construirCsv(datos(["Ta;za"]), t.listado);
    expect(solo).toContain('"Ta;za";2;');
  });
  it("sin ventas: solo encabezado, ítems y total en cero", () => {
    expect(filas(construirCsv({ ...datos([]), total: 0, cantidadItems: 0 }, t.listado)).slice(1)).toEqual([
      "Ítems vendidos;0;;",
      "Total vendido;;;0,00",
      "",
    ]);
  });
  it("neutraliza fórmulas: antepone ' a textos que empiezan con = + - @ tab o CR, pero no a los importes", () => {
    for (const inicio of ["=SUMA(A1)", "+54 11", "-cmd", "@x", "\tx", "\rx"]) {
      const f = filas(construirCsv(datos([inicio]), t.listado))[1];
      expect(f.startsWith(`'${inicio}`) || f.startsWith(`"'${inicio}`)).toBe(true);
    }
    const neg = construirCsv({ ...datos(["Café"]), total: -250 }, t.listado);
    expect(neg).toContain("Total vendido;;;-2,50");
    expect(filas(construirCsv(datos(["Café"]), t.listado))[1]).toBe("Café;2;1500,50;3001,00");
  });
  it("celdaSegura solo toca textos peligrosos", () => {
    expect(celdaSegura("=1+1")).toBe("'=1+1");
    expect(celdaSegura("Café")).toBe("Café");
  });
});

describe("S12: líneas de atajos", () => {
  it("el CSV trae la fila de un atajo con su precio de $ 15.000", () => {
    const d: DatosListado = { ...datos([]), lineas: [{ nombre: "Fernet 2x1", cantidad: 2, precioUnitario: 1500000, subtotal: 3000000 }], total: 3000000, cantidadItems: 2 };
    expect(filas(construirCsv(d, t.listado))).toContain("Fernet 2x1;2;15000,00;30000,00");
  });
});
