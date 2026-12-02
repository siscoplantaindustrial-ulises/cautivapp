import { describe, expect, it } from "vitest";
import { bars } from "@/bars";
import { DIENTE, estetica, FONDO, TINTA_MAX, TINTA_MIN } from "./papel";
import type { ConfigRecibo, DatosRecibo } from "./pdf";
import { ANCHO_PT, maquetar } from "./pdf";

// recibo-pdf S1c: the receipt looks really printed — cut paper, crumpled texture, worn ink.
const base: ConfigRecibo = {
  nombre: "Bar Prueba",
  zonaHoraria: "America/Argentina/Buenos_Aires",
  textos: bars["la-cautiva"].copy.recibos,
};
const pago: DatosRecibo = {
  _id: "r1",
  numero: 123,
  tipo: "pago",
  numeroOriginal: null,
  emitidoEn: Date.UTC(2026, 10, 24, 23, 30, 0),
  canal: "takeaway",
  operacion: "MP-998877",
  medio: "mercadopago",
  estadoPago: "approved",
  lineas: [{ nombre: "Flan", variantes: [], cantidad: 1, precioUnitario: 250000, total: 250000 }],
  total: 250000,
  montoDevuelto: null,
};
const m = maquetar(pago, base);
const e = estetica(m, pago.numero);

const numeros = (path: string) => (path.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
const puntos = (path: string) => {
  const n = numeros(path);
  return Array.from({ length: n.length / 2 }, (_, i) => [n[2 * i], n[2 * i + 1]] as const);
};

describe("printed-paper look", () => {
  it("is the same for the same receipt and changes with the receipt number", () => {
    expect(estetica(m, 123)).toEqual(e);
    expect(estetica(m, 124)).not.toEqual(e);
  });

  it("floats an 80 mm paper on a background margin", () => {
    expect(e.papel.ancho).toBeCloseTo(ANCHO_PT, 5);
    expect(e.papel.alto).toBe(m.alto);
    expect(e.pagina.ancho).toBeCloseTo(ANCHO_PT + 2 * FONDO, 5);
    expect(e.pagina.alto).toBe(m.alto + 2 * FONDO);
    expect(FONDO).toBeGreaterThan(DIENTE.alto + 2);
  });

  it("cuts the top and bottom edges in teeth that stay on the page", () => {
    const p = puntos(e.contorno);
    const ys = p.map(([, y]) => y);
    const arriba = new Set(ys.filter((y) => y <= e.papel.y));
    const abajo = new Set(ys.filter((y) => y >= e.papel.y + e.papel.alto));
    expect([...arriba].sort()).toEqual([e.papel.y - DIENTE.alto, e.papel.y].sort());
    expect([...abajo].sort()).toEqual([e.papel.y + e.papel.alto, e.papel.y + e.papel.alto + DIENTE.alto].sort());
    const dientes = Math.floor(e.papel.ancho / DIENTE.ancho);
    expect(p.filter(([, y]) => y === e.papel.y - DIENTE.alto).length).toBeGreaterThanOrEqual(dientes);
    expect(p.filter(([, y]) => y === e.papel.y + e.papel.alto + DIENTE.alto).length).toBeGreaterThanOrEqual(dientes);
    for (const [x, y] of p) {
      expect(x).toBeGreaterThanOrEqual(e.papel.x - 0.001);
      expect(x).toBeLessThanOrEqual(e.papel.x + e.papel.ancho + 0.001);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(e.pagina.alto);
    }
  });

  it("crumples the paper with faint facets inside the sheet", () => {
    expect(e.facetas.length).toBeGreaterThan(20);
    for (const f of e.facetas) {
      expect(f.opacidad).toBeGreaterThan(0);
      expect(f.opacidad).toBeLessThanOrEqual(0.08);
      for (const [x, y] of f.puntos) {
        expect(x).toBeGreaterThanOrEqual(e.papel.x - 0.001);
        expect(x).toBeLessThanOrEqual(e.papel.x + e.papel.ancho + 0.001);
        expect(y).toBeGreaterThanOrEqual(e.papel.y - 0.001);
        expect(y).toBeLessThanOrEqual(e.papel.y + e.papel.alto + 0.001);
      }
    }
  });

  it("wears the ink: uneven strength, never too faint to read", () => {
    expect(e.tintas).toHaveLength(m.ops.length);
    for (const t of e.tintas) {
      expect(t).toBeGreaterThanOrEqual(TINTA_MIN);
      expect(t).toBeLessThanOrEqual(TINTA_MAX);
    }
    expect(TINTA_MIN).toBeGreaterThanOrEqual(0.7);
    expect(new Set(e.tintas.map((t) => t.toFixed(3))).size).toBeGreaterThan(3);
  });

  it("drops small specks of missing ink only over printed text", () => {
    expect(e.motas.length).toBeGreaterThan(10);
    const cajas = m.ops.flatMap((o) =>
      o.t === "texto"
        ? [{ x0: e.papel.x + o.x, x1: e.papel.x + o.x + o.texto.length * o.size * 0.6, y0: e.papel.y + o.y - o.size, y1: e.papel.y + o.y }]
        : [],
    );
    for (const mota of e.motas) {
      expect(mota.r).toBeGreaterThan(0);
      expect(mota.r).toBeLessThanOrEqual(0.7);
      expect(cajas.some((c) => mota.x >= c.x0 && mota.x <= c.x1 && mota.y >= c.y0 && mota.y <= c.y1)).toBe(true);
    }
  });
});
