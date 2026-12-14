import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import { formatearPesos } from "@/lib/carta/dinero";
import { sanitizar } from "@/lib/recibos/pdf";
import { formatearHora } from "@/lib/listos/hora";
import { fechaCorta, rangoHorario, type DatosListado } from "./listado";
import { rellenar } from "./resumen";

/**
 * venta-rapida S8: el listado como PDF A4 (Helvetica), puro. `maquetar` lo reparte en páginas como operaciones
 * de dibujo (testeable, con la medición de texto inyectada); `construirPdf` las dibuja. Mismo enfoque que el PDF de recibos.
 */

export interface TextosPdf {
  rotulo: string;
  titulo: string;
  fecha: string;
  apertura: string;
  cierre: string;
  abrio: string;
  cerro: string;
  columnas: { producto: string; cantidad: string; precioUnitario: string; subtotal: string };
  sinVentas: string;
  itemsVendidos: string;
  totalVendido: string;
  pagina: string;
  rango: string;
}
export interface ConfigPdf {
  nombreBar: string;
  zonaHoraria: string;
  textos: TextosPdf;
}
export type Medir = (texto: string, size: number, negrita: boolean) => number;
export type Op =
  | { t: "texto"; texto: string; x: number; y: number; size: number; negrita: boolean }
  | { t: "linea"; x1: number; x2: number; y: number };

const ANCHO = 595.28;
const ALTO = 841.89;
const M = 48;
const DER = ANCHO - M;
const COL_PRECIO = DER - 95;
const COL_CANT = COL_PRECIO - 95;
const ANCHO_NOMBRE = 260;
const TAM = 10;
const ALTO_LINEA = 13;
/** Espacio que se reserva al pie para la numeración de páginas. */
const PIE = 28;

/** Corta en palabras; la que no entra sola en una línea se parte. */
function envolver(texto: string, ancho: number, medir: Medir): string[] {
  const out: string[] = [];
  let actual = "";
  const cabe = (s: string) => medir(s, TAM, false) <= ancho;
  for (const palabra of texto.split(" ").filter((w) => w !== "")) {
    let w = palabra;
    while (!cabe(w)) {
      let n = w.length - 1;
      while (n > 1 && !cabe(w.slice(0, n))) n--;
      if (actual !== "") {
        out.push(actual);
        actual = "";
      }
      out.push(w.slice(0, n));
      w = w.slice(n);
    }
    if (actual === "") actual = w;
    else if (cabe(`${actual} ${w}`)) actual += ` ${w}`;
    else {
      out.push(actual);
      actual = w;
    }
  }
  return actual === "" ? out : [...out, actual];
}

export function maquetar(d: DatosListado, c: ConfigPdf, medir: Medir): Op[][] {
  const t = c.textos;
  const paginas: Op[][] = [[]];
  let y = M;
  const ops = () => paginas[paginas.length - 1];
  const texto = (s: string, x: number, size: number, negrita: boolean, derecha = false) => {
    const limpio = sanitizar(s);
    ops().push({ t: "texto", texto: limpio, x: derecha ? x - medir(limpio, size, negrita) : x, y: y + size, size, negrita });
  };
  const regla = (grosor = 0) => {
    ops().push({ t: "linea", x1: M, x2: DER, y: y + grosor });
  };
  const disponible = () => ALTO - M - PIE - y;

  texto(c.nombreBar.toUpperCase(), M, 9, true);
  y += 16;
  texto(t.rotulo, M, 22, true);
  y += 32;
  const meta = [t.titulo, `${t.fecha}: ${fechaCorta(d.cerradoEn ?? d.abiertoEn, c.zonaHoraria)}`];
  meta.push(
    d.cerradoEn === null
      ? `${t.apertura}: ${formatearHora(d.abiertoEn, c.zonaHoraria)} h`
      : `${t.apertura} – ${t.cierre}: ${rangoHorario(d.abiertoEn, d.cerradoEn, c.zonaHoraria, t.rango)}`,
  );
  const quien = [d.abiertoPor && `${t.abrio}: ${d.abiertoPor.nombre}`, d.cerradoPor && `${t.cerro}: ${d.cerradoPor.nombre}`].filter(Boolean);
  if (quien.length > 0) meta.push(quien.join("   "));
  for (const m of meta) {
    texto(m, M, TAM, false);
    y += ALTO_LINEA;
  }
  y += 10;

  const encabezado = () => {
    texto(t.columnas.producto, M, 9, true);
    texto(t.columnas.cantidad, COL_CANT, 9, true, true);
    texto(t.columnas.precioUnitario, COL_PRECIO, 9, true, true);
    texto(t.columnas.subtotal, DER, 9, true, true);
    y += 14;
    regla();
    y += 6;
  };
  const nuevaPagina = () => {
    paginas.push([]);
    y = M;
  };
  encabezado();

  if (d.lineas.length === 0) {
    texto(t.sinVentas, M, TAM, false);
    y += ALTO_LINEA + 6;
  }
  for (const l of d.lineas) {
    const partes = envolver(sanitizar(l.nombre), ANCHO_NOMBRE, medir);
    const alto = Math.max(1, partes.length) * ALTO_LINEA + 6;
    if (alto > disponible()) {
      nuevaPagina();
      encabezado();
    }
    texto(String(l.cantidad), COL_CANT, TAM, false, true);
    texto(formatearPesos(l.precioUnitario), COL_PRECIO, TAM, false, true);
    texto(formatearPesos(l.subtotal), DER, TAM, false, true);
    for (const p of partes) {
      texto(p, M, TAM, false);
      y += ALTO_LINEA;
    }
    y += 6;
  }

  // Cierre: ítems y total juntos, nunca solos en una hoja sin su ruptura de tabla.
  if (60 > disponible()) nuevaPagina();
  regla();
  y += 8;
  texto(t.itemsVendidos, M, TAM, false);
  texto(String(d.cantidadItems), DER, TAM, false, true);
  y += 20;
  texto(t.totalVendido, M, 12, true);
  texto(formatearPesos(d.total), DER, 14, true, true);

  paginas.forEach((p, i) => {
    const s = sanitizar(rellenar(t.pagina, { n: i + 1, total: paginas.length }));
    p.push({ t: "texto", texto: s, x: (ANCHO - medir(s, 8, false)) / 2, y: ALTO - M / 2, size: 8, negrita: false });
  });
  return paginas;
}

/** El listado como bytes de PDF. */
export async function construirPdf(d: DatosListado, c: ConfigPdf): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(c.textos.rotulo);
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const negrita = await doc.embedFont(StandardFonts.HelveticaBold);
  const medir: Medir = (s, size, b) => (b ? negrita : normal).widthOfTextAtSize(s, size);
  const tinta = rgb(0.1, 0.1, 0.12);
  for (const ops of maquetar(d, c, medir)) {
    const page = doc.addPage([ANCHO, ALTO]);
    for (const o of ops) {
      if (o.t === "texto") {
        page.drawText(o.texto, { x: o.x, y: ALTO - o.y, size: o.size, font: o.negrita ? negrita : normal, color: tinta });
      } else {
        page.drawLine({ start: { x: o.x1, y: ALTO - o.y }, end: { x: o.x2, y: ALTO - o.y }, thickness: 0.8, color: tinta });
      }
    }
  }
  return doc.save();
}
