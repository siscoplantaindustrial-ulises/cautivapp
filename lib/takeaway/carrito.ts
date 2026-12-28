/** S2: the take away cart as plain data and pure functions (the UI keeps it in state + localStorage). */

export const NOTAS_MAX = 140;
export const CANTIDAD_MAX = 99;

export interface Linea {
  id: string;
  productId: string;
  nombre: string;
  /** Chosen modifier option ids, as sent to the server. */
  opciones: string[];
  /** "Grupo: Opción" labels, for display only. */
  variantes: string[];
  /** Server-computed price of one unit when it was added (centavos); informative. */
  precioUnitario: number;
  notas: string;
  cantidad: number;
  /** Half a portion; `nombre` and `precioUnitario` already say so. */
  media?: boolean;
}

export type Carrito = Linea[];
export type NuevaLinea = Omit<Linea, "id">;

/** Visible characters (an emoji is 1), like the server's `largoVisible`. */
export function largoNotas(notas: string): number {
  return [...notas].length;
}

/** Cuts to NOTAS_MAX visible characters without splitting an emoji. */
export function recortarNotas(notas: string): string {
  return [...notas].slice(0, NOTAS_MAX).join("");
}

/** Trimmed and cut to the server limit. */
export function normalizarNotas(notas: string): string {
  return recortarNotas(notas.trim());
}

const clave = (l: Pick<Linea, "productId" | "opciones" | "notas" | "media">) =>
  `${l.productId}|${[...l.opciones].sort().join(",")}|${l.notas}|${l.media === true}`;

const acotar = (n: number) => Math.min(CANTIDAD_MAX, Math.max(1, Math.floor(n)));

let contador = 0;
const nuevoId = () => `l${Date.now().toString(36)}${(contador++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Adds a line; the same product, options and notes add up instead of repeating. */
export function agregar(carrito: Carrito, nueva: NuevaLinea): Carrito {
  const linea = { ...nueva, notas: normalizarNotas(nueva.notas), cantidad: acotar(nueva.cantidad) };
  const k = clave(linea);
  const existente = carrito.find((l) => clave(l) === k);
  if (existente === undefined) return [...carrito, { ...linea, id: nuevoId() }];
  return carrito.map((l) => (l === existente ? { ...l, cantidad: acotar(l.cantidad + linea.cantidad) } : l));
}

/** Sets the quantity (1–99); zero or less removes the line. */
export function cambiarCantidad(carrito: Carrito, id: string, cantidad: number): Carrito {
  if (cantidad < 1) return quitar(carrito, id);
  return carrito.map((l) => (l.id === id ? { ...l, cantidad: acotar(cantidad) } : l));
}

export function quitar(carrito: Carrito, id: string): Carrito {
  return carrito.filter((l) => l.id !== id);
}

export const totalCarrito = (carrito: Carrito) => carrito.reduce((a, l) => a + l.precioUnitario * l.cantidad, 0);
export const cantidadTotal = (carrito: Carrito) => carrito.reduce((a, l) => a + l.cantidad, 0);

/** S13: lines whose product is not available in the live carta (`vivo`: product id → disponible). */
export function lineasNoDisponibles(carrito: Carrito, vivo: ReadonlyMap<string, boolean>): Linea[] {
  return carrito.filter((l) => vivo.get(l.productId) !== true);
}
