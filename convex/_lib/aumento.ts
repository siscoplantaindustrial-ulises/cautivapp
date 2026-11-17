import { accessError } from "./errors";

/** Sanity bounds of a mass increase, in percent (a typo like 120 instead of 12 is caught). */
export const PORCENTAJE_MIN = -90;
export const PORCENTAJE_MAX = 100;

/**
 * S6: the percentage must be finite, non-zero, within bounds and have at most two
 * decimals. Anything else is INVALID_INPUT.
 */
export function validPorcentaje(value: number): number {
  if (
    !Number.isFinite(value) ||
    value === 0 ||
    value < PORCENTAJE_MIN ||
    value > PORCENTAJE_MAX ||
    Math.abs(value * 100 - Math.round(value * 100)) > 1e-6
  ) {
    throw accessError("INVALID_INPUT");
  }
  return value;
}

/**
 * R2: new price in cents = price × (1 + porcentaje/100), rounded to the nearest
 * multiple of `unidad` cents, half up (a tie goes to the higher price). Integer
 * arithmetic only, so there is no floating-point drift. May return 0 for a deep
 * decrease on a cheap product: the caller rejects that (R1).
 */
export function calcularAumento(precio: number, porcentaje: number, unidad: number): number {
  const centesimas = Math.round(porcentaje * 100);
  const numerador = precio * (10000 + centesimas);
  const denominador = 10000 * unidad;
  const a = 2 * numerador + denominador;
  const b = 2 * denominador;
  return ((a - (a % b)) / b) * unidad;
}
