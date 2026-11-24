import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { bars } from "@/bars";
import { FONDO } from "./papel";
import type { ConfigRecibo, DatosRecibo } from "./pdf";
import { ANCHO_PT, construirPdf, formatearNumero, maquetar, sanitizar } from "./pdf";

const textos = bars["la-cautiva"].copy.recibos;
const base: ConfigRecibo = { nombre: "Bar Prueba", zonaHoraria: "America/Argentina/Buenos_Aires", textos };
const pago: DatosRecibo = {
  _id: "r1",
  numero: 123,
  tipo: "pago",
  numeroOriginal: null,
  // 2026-11-24 23:30 UTC = 20:30 in Buenos Aires
  emitidoEn: Date.UTC(2026, 10, 24, 23, 30, 0),
  canal: "takeaway",
  operacion: "MP-998877",
  medio: "mercadopago",
  estadoPago: "approved",
  lineas: [
    { nombre: "Milanesa napolitana", variantes: ["Guarnición: papas fritas"], cantidad: 2, precioUnitario: 650000, total: 1300000 },
    { nombre: "Flan", variantes: [], cantidad: 1, precioUnitario: 250000, total: 250000 },
  ],
  total: 1550000,
  montoDevuelto: null,
};
const devolucion: DatosRecibo = { ...pago, numero: 124, tipo: "devolucion", numeroOriginal: 123, montoDevuelto: 500000 };

const lineas = (d: DatosRecibo, c: ConfigRecibo = base) =>
  maquetar(d, c).ops.flatMap((o) => (o.t === "texto" ? [o.texto] : []));
const todo = (d: DatosRecibo, c: ConfigRecibo = base) => lineas(d, c).join("\n");

describe("receipt layout", () => {
  it("zero-pads the receipt number", () => {
    expect(formatearNumero(123)).toBe("000123");
    expect(formatearNumero(1234567)).toBe("1234567");
    expect(lineas(pago)).toContain("Recibo N° 000123");
  });

  it("always shows the S2 legend", () => {
    const plano = (d: DatosRecibo) => todo(d).replaceAll("\n", " ");
    expect(plano(pago)).toContain(textos.leyenda);
    expect(textos.leyenda).toBe("Comprobante interno de pago. No válido como factura.");
    expect(plano(devolucion)).toContain(textos.leyenda);
  });

  it("prints the bar name in bold caps, centered", () => {
    const op = maquetar(pago, base).ops.find((o) => o.t === "texto" && o.texto === "BAR PRUEBA");
    expect(op).toMatchObject({ negrita: true });
  });

  it("omits address, CUIT and phone when unset and prints them when set", () => {
    const sin = todo(pago);
    expect(sin).not.toMatch(/Dirección|CUIT|Tel\./);
    const con = todo(pago, { ...base, direccion: "Belgrano 123", cuit: "30-12345678-9", telefono: "11 5555-1234" });
    expect(con).toContain("Dirección: Belgrano 123");
    expect(con).toContain("CUIT: 30-12345678-9");
    expect(con).toContain("Tel. 11 5555-1234");
    expect(todo(pago, { ...base, direccion: "   " })).not.toContain("Dirección");
  });

  it("shows date and time in the bar time zone", () => {
    expect(todo(pago)).toContain("24/11/2026 20:30");
  });

  it("formats items, total, medio, estado, canal and operation", () => {
    const t = todo(pago);
    expect(t).toContain("2 x Milanesa napolitana");
    expect(t).toContain("$ 13.000");
    expect(t).toContain("Guarnición: papas fritas");
    expect(t).toContain("$ 15.500");
    expect(t).toContain("Mercado Pago");
    expect(t).toContain("Aprobado");
    expect(t).toContain("Take away");
    expect(t).toContain("MP-998877");
  });

  it("labels a refund receipt with the original number and the refunded amount", () => {
    const t = todo(devolucion);
    expect(t).toContain("RECIBO DE DEVOLUCIÓN");
    expect(t).toContain("Devolución del recibo N° 000123");
    expect(t).toContain("Recibo N° 000124");
    expect(t).toContain("$ 5.000");
    expect(todo(pago)).not.toContain("Devolución del recibo");
  });

  it("draws the barcode as rectangles", () => {
    const rects = maquetar(pago, base).ops.filter((o) => o.t === "rect");
    expect(rects.length).toBeGreaterThan(15);
  });

  it("keeps text inside WinAnsi", () => {
    expect(sanitizar("Año ñandú café ¡Ok!")).toBe("Año ñandú café ¡Ok!");
    expect(sanitizar("Pizza 🍕 \u4e2d")).toBe("Pizza ? ?");
    expect(sanitizar("a\nb\tc")).toBe("a b c");
    const ext: DatosRecibo = { ...pago, lineas: [{ nombre: "Sushi 🍣", variantes: [], cantidad: 1, precioUnitario: 100, total: 100 }] };
    expect(todo(ext)).not.toContain("🍣");
  });

  it("wraps long lines so nothing leaves the page", () => {
    const largo: DatosRecibo = {
      ...pago,
      lineas: [{ nombre: "Plato con un nombre extremadamente largo que no entra en una sola línea del ticket", variantes: [], cantidad: 1, precioUnitario: 100, total: 100 }],
    };
    const m = maquetar(largo, base);
    for (const o of m.ops) {
      if (o.t === "texto") expect(o.x + o.texto.length * o.size * 0.6).toBeLessThanOrEqual(ANCHO_PT + 0.01);
    }
  });
});

describe("PDF bytes", () => {
  it("builds a readable PDF: 80 mm paper on a background margin, height follows the content", async () => {
    const bytes = await construirPdf(pago, base);
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
    const { width, height } = doc.getPage(0).getSize();
    expect(width).toBeCloseTo((80 / 25.4) * 72 + 2 * FONDO, 1);
    expect(height).toBe(maquetar(pago, base).alto + 2 * FONDO);
    const corto = await PDFDocument.load(await construirPdf({ ...pago, lineas: [pago.lineas[0]] }, base));
    expect(height).toBeGreaterThan(corto.getPage(0).getSize().height);
  });

  it("builds the refund receipt too", async () => {
    const doc = await PDFDocument.load(await construirPdf(devolucion, base));
    expect(doc.getPage(0).getSize().width).toBeCloseTo(226.77 + 2 * FONDO, 1);
  });
});
