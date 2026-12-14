/** Permisos que solo tiene quien gestiona el bar: quien tiene alguno aterriza en el panel. */
export const PERMISOS_DE_PANEL = [
  "users.manage",
  "settings.manage",
  "reports.read",
  "cash.open",
  "products.write",
  "promos.manage",
  "points.manage",
  "reservations.manage",
  "quickSales.manage",
] as const;

type Permisos = ReadonlySet<string> | readonly string[];

const tiene = (permisos: Permisos, permiso: string) =>
  Array.isArray(permisos) ? permisos.includes(permiso) : (permisos as ReadonlySet<string>).has(permiso);

/**
 * Adónde va cada persona al ingresar (L6): panel si tiene algún permiso de gestión;
 * si no, mozo (tables.open), cocina (orders.prepare) o, si no es personal, el inicio
 * del comensal. Es comodidad: cada entrada vuelve a exigir su permiso en el servidor.
 */
export function rutaDeAterrizaje(permisos: Permisos | null | undefined): string {
  if (!permisos) return "/";
  if (PERMISOS_DE_PANEL.some((p) => tiene(permisos, p))) return "/panel";
  if (tiene(permisos, "tables.open")) return "/mozo";
  if (tiene(permisos, "orders.prepare")) return "/cocina";
  return "/";
}
