import { PERMISSIONS } from "@/convex/_lib/catalog";
import { alternarPermiso } from "./personal";

/**
 * Permisos del catálogo cuya función todavía no existe en la app (no hay pantalla ni
 * flujo que los use): cupones, caja, puntos y reportes. La pantalla de roles no los
 * lista (S12), pero siguen en el catálogo y en los roles guardados: es solo presentación.
 */
export const PERMISOS_SIN_FUNCION: readonly string[] = [
  "coupons.redeem",
  "cash.open",
  "cash.close",
  "points.manage",
  "reports.read",
];

/** Permisos que la pantalla de roles muestra, en el orden del catálogo. */
export function permisosVisibles<T extends string>(catalogo: readonly T[]): T[] {
  return catalogo.filter((p) => !PERMISOS_SIN_FUNCION.includes(p));
}

/** Alterna un permiso visible conservando los ocultos que el rol ya tiene y sin agregar otros. */
export function alternarPermisoVisible(actuales: readonly string[], permiso: string): string[] {
  return alternarPermiso(actuales, permiso, PERMISSIONS);
}

/** Cantidad de permisos del rol que la pantalla lista. */
export function contarPermisosVisibles(permisos: readonly string[]): number {
  return permisos.filter((p) => !PERMISOS_SIN_FUNCION.includes(p)).length;
}
