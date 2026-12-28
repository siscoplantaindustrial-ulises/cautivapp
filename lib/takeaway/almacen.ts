import type { Carrito, Linea } from "./carrito";

/** Browser storage helpers: pure string in / string out, so they are testable without a DOM. */
export const CLAVE_CARRITO = "takeaway:carrito";
export const CLAVE_TOKENS = "takeaway:pedidos";
export const TOKENS_MAX = 10;

function parsear(raw: string | null): unknown {
  if (raw === null) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

const esLinea = (x: unknown): x is Linea => {
  if (typeof x !== "object" || x === null) return false;
  const l = x as Record<string, unknown>;
  return (
    typeof l.id === "string" &&
    typeof l.productId === "string" &&
    typeof l.nombre === "string" &&
    Array.isArray(l.opciones) &&
    l.opciones.every((o) => typeof o === "string") &&
    Array.isArray(l.variantes) &&
    l.variantes.every((o) => typeof o === "string") &&
    typeof l.precioUnitario === "number" &&
    (l.media === undefined || typeof l.media === "boolean") &&
    typeof l.notas === "string" &&
    typeof l.cantidad === "number" &&
    Number.isInteger(l.cantidad) &&
    l.cantidad >= 1
  );
};

export function leerCarrito(raw: string | null): Carrito {
  const datos = parsear(raw);
  return Array.isArray(datos) ? datos.filter(esLinea) : [];
}

export const escribirCarrito = (carrito: Carrito): string => JSON.stringify(carrito);

export function leerTokens(raw: string | null): string[] {
  const datos = parsear(raw);
  return Array.isArray(datos) ? datos.filter((t): t is string => typeof t === "string").slice(0, TOKENS_MAX) : [];
}

/** Puts `token` first, drops repeats and keeps the last 10. Returns the new raw value. */
export function guardarToken(raw: string | null, token: string): string {
  const resto = leerTokens(raw).filter((t) => t !== token);
  return JSON.stringify([token, ...resto].slice(0, TOKENS_MAX));
}
