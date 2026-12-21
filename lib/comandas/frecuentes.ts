/**
 * comandas-mozo (agilidad): "Lo que más cargás". Units sent per product, counted on this device: no
 * query, no cost, and it learns what each waiter sells.
 */

export type Usos = Record<string, number>;

export const CLAVE_FRECUENTES = "mozo.frecuentes";
export const FRECUENTES_MAX = 8;
/** Below this the row would be noise. */
const FRECUENTES_MIN = 3;
/** Past this total every count is halved, so what sells now outweighs last season. */
const TOPE = 600;

export function leerUsos(raw: string | null): Usos {
  if (raw === null) return {};
  try {
    const d: unknown = JSON.parse(raw);
    if (typeof d !== "object" || d === null || Array.isArray(d)) return {};
    return Object.fromEntries(Object.entries(d).filter((e): e is [string, number] => typeof e[1] === "number" && Number.isFinite(e[1]) && e[1] > 0));
  } catch {
    return {};
  }
}

export function sumarUsos(usos: Usos, items: readonly { productId: string; cantidad: number }[]): Usos {
  const nuevos: Usos = { ...usos };
  for (const i of items) nuevos[i.productId] = (nuevos[i.productId] ?? 0) + i.cantidad;
  const total = Object.values(nuevos).reduce((n, x) => n + x, 0);
  if (total <= TOPE) return nuevos;
  return Object.fromEntries(Object.entries(nuevos).flatMap(([id, n]) => (n >= 2 ? [[id, Math.floor(n / 2)]] : [])));
}

/** The most sent products that can be loaded now, most used first; none until there are enough to help. */
export function masCargados<P extends { _id: string; disponible: boolean }>(productos: readonly P[], usos: Usos): P[] {
  const con = productos.filter((p) => p.disponible && (usos[p._id] ?? 0) > 0);
  if (con.length < FRECUENTES_MIN) return [];
  return con.sort((a, b) => (usos[b._id] ?? 0) - (usos[a._id] ?? 0)).slice(0, FRECUENTES_MAX);
}

/** Counts a comanda that went out. Losing the count is harmless: it never evicts anything from a full storage. */
export function anotarUsos(items: readonly { productId: string; cantidad: number }[]): void {
  try {
    window.localStorage.setItem(CLAVE_FRECUENTES, JSON.stringify(sumarUsos(leerUsos(window.localStorage.getItem(CLAVE_FRECUENTES)), items)));
  } catch {
    // Private mode or full storage: there are no frequent products, and the comanda is not affected.
  }
}

export function usosGuardados(): Usos {
  try {
    return leerUsos(window.localStorage.getItem(CLAVE_FRECUENTES));
  } catch {
    return {};
  }
}
