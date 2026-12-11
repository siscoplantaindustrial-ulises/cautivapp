import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import type { TextosRecibos } from "@/bars";
import { formatearPesos } from "@/lib/carta/dinero";
import { modulosCode128 } from "./code128";
import { estetica } from "./papel";

/**
 * recibo-pdf S1b: till-receipt PDF (80 mm wide, monospaced, height follows the content), pure.
 * `maquetar` lays the receipt out as drawing operations (testable); `construirPdf` renders them.
 * Amounts are integer cents ARS.
 */

export const ANCHO_PT = (80 / 25.4) * 72;
const MARGEN = 8;
const UTIL = ANCHO_PT - 2 * MARGEN;
/** Courier glyph advance, as a fraction of the font size. */
const AVANCE = 0.6;
const TAM = 8;
const COLS = Math.floor(UTIL / (TAM * AVANCE));
const INTERLINEA = 1.35;

export interface LineaRecibo {
  nombre: string;
  variantes: string[];
  cantidad: number;
  precioUnitario: number;
  total: number;
}

/** What `recibos:*` queries return (see `vistaRecibo` in convex/_lib/recibos.ts). */
export interface DatosRecibo {
  _id: string;
  numero: number;
  tipo: "pago" | "devolucion" | "cuenta";
  numeroOriginal: number | null;
  emitidoEn: number;
  canal: "takeaway" | "viandas" | "mesa";
  /** Table number of a table receipt (recibo-mesa). */
  mesa?: number | null;
  operacion: string;
  /** Null on the full-bill receipt (`pagos` instead). */
  medio: string | null;
  /** Full-bill receipt (recibo-mesa S5): what was paid per medio, amounts only. */
  pagos?: { medio: string; monto: number }[] | null;
  estadoPago: string;
  lineas: LineaRecibo[];
  total: number;
  /** Table receipts only, present when the snapshot has them: line totals − descuento − promo − pagadoAntes + propina = total. */
  propina?: number | null;
  descuento?: number | null;
  promo?: number | null;
  pagadoAntes?: number | null;
  montoDevuelto: number | null;
}

export interface ConfigRecibo {
  nombre: string;
  direccion?: string;
  cuit?: string;
  telefono?: string;
  zonaHoraria: string;
  textos: TextosRecibos;
}

export type Op =
  | { t: "texto"; texto: string; x: number; y: number; size: number; negrita: boolean }
  | { t: "rect"; x: number; y: number; w: number; h: number };

type Alinear = "izq" | "centro" | "der";

/** "000123": at least six digits. */
export const formatearNumero = (n: number): string => String(n).padStart(6, "0");

const WIN_ANSI_EXTRA = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");

/** Keeps text inside WinAnsi (what the built-in fonts encode): accents and ñ stay, the rest becomes "?". */
export function sanitizar(texto: string): string {
  let out = "";
  for (const c of texto.replace(/[\s\u0000-\u001f\u007f]+/g, " ")) {
    const code = c.codePointAt(0)!;
    out += (code >= 32 && code <= 126) || (code >= 160 && code <= 255) || WIN_ANSI_EXTRA.has(c) ? c : "?";
  }
  return out;
}

function rellenar(texto: string, valores: Record<string, string>): string {
  return texto.replace(/\{(\w+)\}/g, (m, k: string) => valores[k] ?? m);
}

/** "dd/mm/aaaa hh:mm" on the clock of the bar's zone. */
function fechaHora(ms: number, zona: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zona,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(ms));
  const p = (type: string) => parts.find((x) => x.type === type)?.value ?? "";
  return `${p("day")}/${p("month")}/${p("year")} ${String(Number(p("hour")) % 24).padStart(2, "0")}:${p("minute")}`;
}

/** Word wrap; words longer than a line are split. */
function envolver(texto: string, ancho: number): string[] {
  const out: string[] = [];
  let actual = "";
  for (const palabra of texto.split(" ").filter((w) => w !== "")) {
    let w = palabra;
    while (w.length > ancho) {
      if (actual !== "") {
        out.push(actual);
        actual = "";
      }
      out.push(w.slice(0, ancho));
      w = w.slice(ancho);
    }
    if (actual === "") actual = w;
    else if (actual.length + 1 + w.length <= ancho) actual += ` ${w}`;
    else {
      out.push(actual);
      actual = w;
    }
  }
  if (actual !== "") out.push(actual);
  return out;
}

export function maquetar(r: DatosRecibo, c: ConfigRecibo): { ancho: number; alto: number; ops: Op[] } {
  const t = c.textos;
  const ops: Op[] = [];
  /** Top of the next line, measured from the top of the page. */
  let y = MARGEN;
  const colsDe = (size: number) => Math.floor(UTIL / (size * AVANCE));

  /** Puts one text at the current line (does not advance). */
  function poner(texto: string, size: number, negrita: boolean, alinear: Alinear) {
    const w = texto.length * size * AVANCE;
    const x = alinear === "centro" ? (ANCHO_PT - w) / 2 : alinear === "der" ? ANCHO_PT - MARGEN - w : MARGEN;
    ops.push({ t: "texto", texto, x, y: y + size, size, negrita });
  }
  function linea(texto: string, size = TAM, negrita = false, alinear: Alinear = "izq") {
    poner(texto, size, negrita, alinear);
    y += size * INTERLINEA;
  }
  function centrado(texto: string, size = TAM, negrita = false) {
    for (const l of envolver(sanitizar(texto), colsDe(size))) linea(l, size, negrita, "centro");
  }
  /** Label left, value right on the same line when it fits; otherwise the value goes on the next lines. */
  function par(etiqueta: string, valor: string, size = TAM, negrita = false) {
    const a = sanitizar(etiqueta);
    const v = sanitizar(valor);
    const cols = colsDe(size);
    if (a.length + 1 + v.length <= cols) {
      poner(a, size, negrita, "izq");
      linea(v, size, negrita, "der");
      return;
    }
    linea(a, size, negrita);
    for (const l of envolver(v, cols)) linea(l, size, negrita, "der");
  }
  const separador = () => {
    y += 3;
    linea(Array.from({ length: Math.ceil(COLS / 2) }, () => "*").join(" ").slice(0, COLS), TAM, false, "centro");
    y += 2;
  };

  // Header
  centrado(c.nombre.toUpperCase(), 12, true);
  y += 2;
  const dato = (v: string | undefined, plantilla: string) => {
    const s = v === undefined ? "" : sanitizar(v).trim();
    if (s !== "") centrado(rellenar(plantilla, { valor: s }));
  };
  dato(c.direccion, t.direccion);
  dato(c.cuit, t.cuit);
  dato(c.telefono, t.telefono);
  separador();

  // Title
  const esDevolucion = r.tipo === "devolucion";
  const esCuenta = r.tipo === "cuenta";
  centrado((esDevolucion ? t.tituloDevolucion : esCuenta ? t.tituloCuenta : t.titulo).toUpperCase(), 10, true);
  centrado(rellenar(t.numero, { numero: formatearNumero(r.numero) }), 9, true);
  if (esDevolucion && r.numeroOriginal !== null) {
    y += 2;
    centrado(rellenar(t.devolucionDe, { numero: formatearNumero(r.numeroOriginal) }), TAM, true);
  }
  y += 3;
  par(t.fecha, fechaHora(r.emitidoEn, c.zonaHoraria));
  par(t.canal, r.canal === "mesa" ? rellenar(t.canalMesa, { mesa: String(r.mesa ?? "") }) : t.canales[r.canal]);
  separador();

  // Items
  par(t.columnas.descripcion, t.columnas.precio, TAM, true);
  linea("-".repeat(COLS));
  for (const l of r.lineas) {
    const precio = sanitizar(formatearPesos(l.total));
    const desc = envolver(`${l.cantidad} x ${sanitizar(l.nombre)}`, COLS - precio.length - 1);
    desc.forEach((d, i) => {
      if (i === 0) poner(precio, TAM, false, "der");
      linea(d);
    });
    if (l.cantidad > 1) linea(`  c/u ${formatearPesos(l.precioUnitario)}`);
    for (const v of l.variantes) for (const e of envolver(sanitizar(v), COLS - 2)) linea(`  ${e}`);
  }
  linea("-".repeat(COLS));

  // Adjustments of a table receipt (only the ones the snapshot has), so the visible arithmetic adds up
  const ajuste = (etiqueta: string, monto: number | null | undefined, signo: 1 | -1) => {
    if (monto !== null && monto !== undefined && monto !== 0) par(etiqueta, formatearPesos(signo * monto));
  };
  ajuste(t.promo, r.promo, -1);
  ajuste(t.descuento, r.descuento, -1);
  ajuste(t.pagadoAntes, r.pagadoAntes, -1);
  ajuste(t.propina, r.propina, 1);

  // Total
  y += 3;
  par(t.total, formatearPesos(r.total), 14, true);
  if (esDevolucion && r.montoDevuelto !== null) par(t.montoDevuelto, formatearPesos(r.montoDevuelto), 14, true);
  y += 3;
  if (esCuenta) {
    // recibo-mesa S5: how the bill was paid, per medio (no names, no devices).
    linea(sanitizar(t.pagos), TAM, true);
    for (const p of r.pagos ?? []) par(t.medios[p.medio] ?? p.medio, formatearPesos(p.monto));
  } else if (r.medio !== null) par(t.medio, t.medios[r.medio] ?? r.medio);
  par(t.estado, t.estados[r.estadoPago] ?? r.estadoPago);
  separador();

  // Operation number
  centrado(t.operacion);
  centrado(r.operacion, 10, true);
  separador();

  // Legend and closing
  centrado(t.leyenda);
  y += 6;
  centrado(t.gracias, 12, true);
  y += 8;

  // Barcode: the receipt number
  const numero = formatearNumero(r.numero);
  const modulos = modulosCode128(numero);
  const quiet = 10;
  const mod = Math.min(2, (UTIL - 2 * quiet) / modulos.length);
  const x0 = (ANCHO_PT - modulos.length * mod) / 2;
  const altoCodigo = 36;
  for (let i = 0; i < modulos.length; ) {
    if (modulos[i] === "0") {
      i++;
      continue;
    }
    let j = i;
    while (j < modulos.length && modulos[j] === "1") j++;
    ops.push({ t: "rect", x: x0 + i * mod, y, w: (j - i) * mod, h: altoCodigo });
    i = j;
  }
  y += altoCodigo + 2;
  centrado(numero);
  y += MARGEN;

  return { ancho: ANCHO_PT, alto: Math.ceil(y), ops };
}

const COLOR_FONDO = rgb(0.9, 0.895, 0.88);
const COLOR_PAPEL = rgb(0.985, 0.98, 0.965);
const COLOR_SOMBRA = rgb(0.1, 0.1, 0.12);
const COLOR_PLIEGUE = rgb(0.35, 0.35, 0.38);
const COLOR_TINTA = rgb(0.16, 0.16, 0.18);

/**
 * The receipt as PDF bytes: an 80 mm cut paper on a background margin (S1c), Courier / Courier-Bold,
 * barcode drawn with rectangles, worn ink.
 */
export async function construirPdf(r: DatosRecibo, c: ConfigRecibo): Promise<Uint8Array> {
  const m = maquetar(r, c);
  const e = estetica(m, r.numero);
  const doc = await PDFDocument.create();
  doc.setTitle(`Recibo ${formatearNumero(r.numero)}`);
  const normal = await doc.embedFont(StandardFonts.Courier);
  const negrita = await doc.embedFont(StandardFonts.CourierBold);
  const alto = e.pagina.alto;
  const page = doc.addPage([e.pagina.ancho, alto]);
  // SVG paths use top-left coordinates: anchor them at the top of the page.
  const svg = (dx = 0, dy = 0) => ({ x: dx, y: alto - dy });

  page.drawRectangle({ x: 0, y: 0, width: e.pagina.ancho, height: alto, color: COLOR_FONDO });
  page.drawSvgPath(e.contorno, { ...svg(2.4, 3.2), color: COLOR_SOMBRA, opacity: 0.06 });
  page.drawSvgPath(e.contorno, { ...svg(1.2, 1.6), color: COLOR_SOMBRA, opacity: 0.1 });
  page.drawSvgPath(e.contorno, { ...svg(), color: COLOR_PAPEL });
  for (const f of e.facetas) {
    const path = `M ${f.puntos.map(([x, y]) => `${x} ${y}`).join(" L ")} Z`;
    page.drawSvgPath(path, { ...svg(), color: f.luz ? rgb(1, 1, 1) : COLOR_PLIEGUE, opacity: f.luz ? f.opacidad * 2 : f.opacidad });
  }

  m.ops.forEach((o, i) => {
    const opacity = e.tintas[i];
    if (o.t === "texto") {
      // `o.y` is the baseline measured from the paper top (line top + size).
      page.drawText(o.texto, {
        x: e.papel.x + o.x,
        y: alto - (e.papel.y + o.y),
        size: o.size,
        font: o.negrita ? negrita : normal,
        color: COLOR_TINTA,
        opacity,
      });
    } else {
      page.drawRectangle({ x: e.papel.x + o.x, y: alto - (e.papel.y + o.y) - o.h, width: o.w, height: o.h, color: COLOR_TINTA, opacity });
    }
  });
  for (const mota of e.motas) {
    page.drawCircle({ x: mota.x, y: alto - mota.y, size: mota.r, color: COLOR_PAPEL, opacity: 0.85 });
  }
  return doc.save();
}
