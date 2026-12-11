/** CSV que Excel en español abre bien (S4): separador `;`, BOM UTF-8 y filas terminadas en CRLF. */

const BOM = "\uFEFF";

function campo(valor: string): string {
  return /[;"\r\n]/.test(valor) ? `"${valor.replaceAll('"', '""')}"` : valor;
}

export function construirCsv(encabezados: readonly string[], filas: readonly (readonly string[])[]): string {
  return BOM + [encabezados, ...filas].map((f) => f.map(campo).join(";") + "\r\n").join("");
}

/** Texto libre de un cliente: si empieza como fórmula (`=`, `+`, `-`, `@`, TAB, CR) Excel la ejecutaría; el apóstrofe la deja como texto. */
export function neutralizarFormula(texto: string): string {
  return /^[=+\-@\t\r]/.test(texto) ? `'${texto}` : texto;
}
