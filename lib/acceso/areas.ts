import type { NavItem } from "@/bars";
import { filtrarNav, puedeEntrar } from "./nav";

/** One entry of the staff (panel, mozo, cocina) as the area switcher needs it. */
export interface Area {
  titulo: string;
  href: string;
  requiere?: string;
  nav?: NavItem[];
}

/** The areas this person can open and that have something to show. With only one there is nothing to switch. */
export function areasVisibles(areas: readonly Area[], permisos: readonly string[]): Area[] {
  const visibles = areas.filter(
    (a) => puedeEntrar(permisos, a) && (a.nav === undefined || filtrarNav(a.nav, permisos).some((i) => i.disponible)),
  );
  return visibles.length > 1 ? visibles : [];
}
