import type { DatosListado } from "./listado";

interface TextosCsv {
  columnas: { producto: string; cantidad: string; precioUnitario: string; subtotal: string };
  itemsVendidos: string;
  totalVendido: string;
}

/** Centavos → pesos para Excel es-AR: coma decimal, siempre dos decimales, sin separador de miles ("1500,50"). */
export function pesosCsv(centavos: number): string {
  const abs = Math.abs(centavos);
  return `${centavos < 0 ? "-" : ""}${Math.floor(abs / 100)},${String(abs % 100).padStart(2, "0")}`;
}

/** Un texto que una planilla leería como fórmula (empieza con = + - @ tab o CR) lleva un ' delante. Solo para textos, nunca para importes. */
export function celdaSegura(texto: string): string {
  return /^[=+\-@\t\r]/.test(texto) ? `'${texto}` : texto;
}

/** Entre comillas si trae `;`, comillas o saltos de línea (las comillas se duplican). */
function celda(valor: string | number): string {
  const s = String(valor);
  return /[;"\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

/** S8: el listado como CSV (`;`, BOM UTF-8 para que Excel lea bien los acentos): encabezado, una fila por producto, ítems y total. */
export function construirCsv(d: DatosListado, t: TextosCsv): string {
  const c = t.columnas;
  const filas: (string | number)[][] = [
    [c.producto, c.cantidad, c.precioUnitario, c.subtotal],
    ...d.lineas.map((l) => [celdaSegura(l.nombre), l.cantidad, pesosCsv(l.precioUnitario), pesosCsv(l.subtotal)]),
    [t.itemsVendidos, d.cantidadItems, "", ""],
    [t.totalVendido, "", "", pesosCsv(d.total)],
  ];
  return `\uFEFF${filas.map((f) => f.map(celda).join(";")).join("\r\n")}\r\n`;
}
