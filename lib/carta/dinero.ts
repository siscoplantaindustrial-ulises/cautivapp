import { PORCENTAJE_MAX, PORCENTAJE_MIN } from "@/convex/_lib/aumento";

/**
 * Pesos que escribe una persona → centavos enteros (R1). Acepta "1500", "1500.5",
 * "1.500,50", "1500,5" y un "$" adelante. Devuelve `null` si no es un importe válido
 * (vacío, letras, más de dos decimales, negativos). El cero devuelve 0: quien llama
 * decide si lo acepta (el precio exige > 0, el adicional ≥ 0).
 */
export function parsearPesos(texto: string): number | null {
  const limpio = texto.replace(/^\s*\$/, "").replace(/\s+/g, "");
  if (limpio === "" || !/^[\d.,]+$/.test(limpio)) return null;
  const ultimaComa = limpio.lastIndexOf(",");
  const ultimoPunto = limpio.lastIndexOf(".");
  let enteros: string;
  let decimales = "";
  if (ultimaComa >= 0) {
    // La coma es el decimal; los puntos, si hay, separan miles.
    enteros = limpio.slice(0, ultimaComa);
    decimales = limpio.slice(ultimaComa + 1);
    if (enteros.includes(",") || !/^(\d{1,3}(\.\d{3})+|\d*)$/.test(enteros)) return null;
    enteros = enteros.replaceAll(".", "");
  } else if (ultimoPunto >= 0) {
    if (/^\d{1,3}(\.\d{3})+$/.test(limpio)) {
      enteros = limpio.replaceAll(".", ""); // "1.500" = mil quinientos
    } else if (limpio.indexOf(".") === ultimoPunto) {
      enteros = limpio.slice(0, ultimoPunto); // "1500.5"
      decimales = limpio.slice(ultimoPunto + 1);
    } else {
      return null;
    }
  } else {
    enteros = limpio;
  }
  if (enteros === "" && decimales === "") return null;
  if (decimales.length > 2 || !/^\d*$/.test(decimales)) return null;
  const centavos = Number(enteros || "0") * 100 + Number(decimales.padEnd(2, "0") || "0");
  return Number.isSafeInteger(centavos) ? centavos : null;
}

function conMiles(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

/** "$ 1.500" o "$ 1.500,50": los centavos solo si hay. Determinista (no depende del ICU). */
export function formatearPesos(centavos: number): string {
  const signo = centavos < 0 ? "-" : "";
  const abs = Math.abs(centavos);
  const pesos = Math.floor(abs / 100);
  const resto = abs % 100;
  return `${signo}$ ${conMiles(pesos)}${resto === 0 ? "" : `,${String(resto).padStart(2, "0")}`}`;
}

/** Para precargar un campo de pesos: "1500" o "1500,5" (sin miles). */
export function centavosATexto(centavos: number): string {
  const pesos = Math.floor(centavos / 100);
  const resto = centavos % 100;
  return resto === 0 ? String(pesos) : `${pesos},${String(resto).padStart(2, "0")}`;
}

/** Porcentaje de un aumento: distinto de cero, entre los límites del servidor, hasta dos decimales. */
export function parsearPorcentaje(texto: string): number | null {
  const limpio = texto.trim().replace(",", ".");
  if (!/^-?\d+(\.\d{1,2})?$/.test(limpio)) return null;
  const n = Number(limpio);
  return n === 0 || n < PORCENTAJE_MIN || n > PORCENTAJE_MAX ? null : n;
}
