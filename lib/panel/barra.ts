import type { NavItem } from "@/bars";

type Item = Pick<NavItem, "href" | "disponible">;

/** Pestañas fijas de la barra de abajo en el celular, en este orden. */
export const PRINCIPALES: readonly string[] = ["/panel/salon", "/panel/pedidos", "/panel/viandas", "/panel/pagos"];
export const MAX_PRINCIPALES = 4;

/**
 * Reparte las pestañas visibles entre la barra (hasta 4) y "Más". Primero van las principales que el miembro ve;
 * si faltan, se completa con las siguientes pestañas visibles que ya existen, en el orden de la navegación.
 */
export function repartirBarra<T extends Item>(visibles: readonly T[]): { principales: T[]; resto: T[] } {
  const fijas = PRINCIPALES.map((href) => visibles.find((i) => i.href === href && i.disponible)).filter(
    (i): i is T => i !== undefined,
  );
  const relleno = visibles.filter((i) => i.disponible && !fijas.includes(i)).slice(0, MAX_PRINCIPALES - fijas.length);
  const principales = [...fijas, ...relleno];
  return { principales, resto: visibles.filter((i) => !principales.includes(i)) };
}

/** Suma de los contadores de las pestañas que quedaron dentro de "Más". */
export function sumaDelResto(resto: readonly Item[], cantidades: Readonly<Record<string, number>> | undefined): number {
  let total = 0;
  for (const { href } of resto) {
    const n = cantidades?.[href];
    if (n !== undefined && Number.isFinite(n) && n > 0) total += Math.floor(n);
  }
  return total;
}
