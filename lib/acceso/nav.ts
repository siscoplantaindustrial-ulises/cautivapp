import type { NavItem } from "@/bars";

type Permisos = ReadonlySet<string> | readonly string[];

const tiene = (permisos: Permisos, permiso: string) =>
  Array.isArray(permisos) ? permisos.includes(permiso) : (permisos as ReadonlySet<string>).has(permiso);

/** Items visibles: los que no piden permiso, o cuyo permiso está entre los efectivos. */
export function filtrarNav<T extends Pick<NavItem, "permiso">>(items: readonly T[], permisos: Permisos): T[] {
  return items.filter((item) => item.permiso === undefined || tiene(permisos, item.permiso));
}

/**
 * Una entrada (mozo, cocina, panel) se abre si el usuario tiene el permiso de la
 * entrada (cuando lo declara) y le queda al menos un item de navegación visible.
 */
export function puedeEntrar(
  permisos: Permisos,
  entrada: { requiere?: string; nav?: readonly Pick<NavItem, "permiso">[] },
): boolean {
  if (entrada.requiere !== undefined && !tiene(permisos, entrada.requiere)) return false;
  if (entrada.nav !== undefined && filtrarNav(entrada.nav, permisos).length === 0) return false;
  return true;
}
