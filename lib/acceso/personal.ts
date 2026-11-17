export type EstadoMembresia = "invitada" | "activa" | "desactivada";

const ORDEN: Record<EstadoMembresia, number> = { activa: 0, invitada: 1, desactivada: 2 };

/** Personal para la lista: activos, luego invitaciones, luego desactivados; por nombre o email dentro de cada grupo. */
export function ordenarPersonal<T extends { estado: EstadoMembresia; nombre: string | null; email: string | null }>(
  filas: readonly T[],
): T[] {
  const clave = (f: T) => (f.nombre ?? f.email ?? "").toLocaleLowerCase("es");
  return [...filas].sort((a, b) => ORDEN[a.estado] - ORDEN[b.estado] || clave(a).localeCompare(clave(b), "es"));
}

/** Rellena los marcadores `{nombre}` de los textos del bar. */
export function rellenar(texto: string, valores: Record<string, string | number>): string {
  return texto.replace(/\{(\w+)\}/g, (entero, clave: string) => (clave in valores ? String(valores[clave]) : entero));
}

/** Agrega o quita un permiso conservando el orden del catálogo. */
export function alternarPermiso(actuales: readonly string[], permiso: string, catalogo: readonly string[]): string[] {
  const set = new Set(actuales);
  if (set.has(permiso)) set.delete(permiso);
  else set.add(permiso);
  return catalogo.filter((p) => set.has(p));
}
