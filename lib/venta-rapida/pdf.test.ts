import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { textosVentaRapida as t } from "@/bars/la-cautiva/textos-venta-rapida";
import type { DatosListado } from "./listado";
import { construirPdf, maquetar, type Medir } from "./pdf";

const ZONA = "America/Argentina/Buenos_Aires";
const cfg = { nombreBar: "Bar Prueba", zonaHoraria: ZONA, textos: t.listado };
const medir: Medir = (texto, size) => texto.length * size * 0.5;
const datos = (n: number, nombre = "Café chico"): DatosListado => ({
  abiertoEn: Date.UTC(2026, 2, 7, 15, 5),
  cerradoEn: Date.UTC(2026, 2, 7, 18, 30),
  abiertoPor: { nombre: "Ana" },
  cerradoPor: { nombre: "Beto" },
  lineas: Array.from({ length: n }, (_, i) => ({ nombre: `${nombre} ${i + 1}`, cantidad: 2, precioUnitario: 220000, subtotal: 440000 })),
  total: 440000 * n,
  cantidadItems: 2 * n,
});
const textos = (paginas: ReturnType<typeof maquetar>) => paginas.map((p) => p.flatMap((o) => (o.t === "texto" ? [o.texto] : [])));

describe("S8: PDF del listado", () => {
  it("la maqueta incluye título, bar, fecha, rango, quién abrió/cerró, líneas, ítems y total", () => {
    const todo = textos(maquetar(datos(2), cfg, medir)).flat().join("\n");
    for (const s of ["BAR PRUEBA", "Venta rápida", "07/03/2026", "12:05 a 15:30 h", "Ana", "Beto", "Café chico 1", "$ 4.400", "Ítems vendidos", "Total vendido", "$ 8.800"]) {
      expect(todo).toContain(s);
    }
  });
  it("una lista corta cabe en una página y se numera", () => {
    const p = maquetar(datos(3), cfg, medir);
    expect(p).toHaveLength(1);
    expect(textos(p)[0]).toContain("Página 1 de 1");
  });
  it("muchas líneas pasan a más páginas, repiten el encabezado y el total queda al final", () => {
    const p = maquetar(datos(120), cfg, medir);
    expect(p.length).toBeGreaterThan(1);
    const t2 = textos(p);
    for (const pagina of t2) expect(pagina).toContain("Producto");
    expect(t2.at(-1)).toContain("Total vendido");
    expect(t2.slice(0, -1).flat()).not.toContain("Total vendido");
    expect(t2.flat().filter((x) => x.startsWith("Café chico"))).toHaveLength(120);
  });
  it("un nombre largo se parte en varias líneas dentro de la columna", () => {
    const largo = "Milanesa napolitana con guarnición de papas fritas y huevo " + "x".repeat(80);
    const ops = maquetar(datos(1, largo), cfg, medir).flat();
    const piezas = ops.flatMap((o) => (o.t === "texto" && o.x === 48 && o.size === 10 ? [o] : []));
    expect(piezas.length).toBeGreaterThan(2);
    for (const o of piezas) expect(medir(o.texto, o.size, false)).toBeLessThanOrEqual(260);
  });
  it("sanea caracteres fuera de WinAnsi", () => {
    const todo = textos(maquetar(datos(1, "Torta 🍰"), cfg, medir)).flat().join("");
    expect(todo).toContain("Torta ?");
  });
  it("S11 sin ventas: la maqueta lleva el aviso, ítems 0 y total $ 0, y el PDF es válido", async () => {
    const vacio = { ...datos(0), total: 0, cantidadItems: 0 };
    const todo = textos(maquetar(vacio, cfg, medir)).flat();
    expect(todo).toContain("No se registraron ventas en este turno.");
    expect(todo).toContain("$ 0");
    const doc = await PDFDocument.load(await construirPdf(vacio, cfg));
    expect(doc.getPageCount()).toBe(1);
  });
  it("construirPdf devuelve un PDF válido con las páginas de la maqueta", async () => {
    const bytes = await construirPdf(datos(120), cfg);
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBeGreaterThan(1);
    expect(doc.getTitle()).toBe("Venta rápida");
    const una = await PDFDocument.load(await construirPdf(datos(2), cfg));
    expect(una.getPageCount()).toBe(1);
  });
});

describe("S12: líneas de atajos", () => {
  it("la maqueta del PDF incluye la línea del atajo con su subtotal", () => {
    const d: DatosListado = { ...datos(0), lineas: [{ nombre: "Fernet 2x1", cantidad: 2, precioUnitario: 1500000, subtotal: 3000000 }], total: 3000000, cantidadItems: 2 };
    const todo = textos(maquetar(d, cfg, medir)).flat().join("\n");
    for (const s of ["Fernet 2x1", "$ 15.000", "$ 30.000"]) expect(todo).toContain(s);
  });
});
