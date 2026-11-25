import type { NavItem } from "@/bars";
import { filtrarNav } from "@/lib/acceso/nav";

/**
 * Primera pestaña del panel a la que la persona puede entrar: disponible y con su permiso.
 * Sin permisos conocidos (Clerk apagado, build de CI) no se filtra por permiso.
 * `null` si no le queda ninguna.
 */
export function primeraPestana(
  nav: readonly NavItem[],
  permisos: ReadonlySet<string> | readonly string[] | null,
): NavItem | null {
  const visibles = permisos === null ? nav : filtrarNav(nav, permisos);
  return visibles.find((item) => item.disponible) ?? null;
}
