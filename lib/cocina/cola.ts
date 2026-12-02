/** Reglas puras de la pantalla de cocina (docs/features/cocina-y-barra.md R4, S5). */

export type ItemDemorable = {
  estadoPreparacion: "pendiente" | "en_preparacion" | "listo" | "entregado";
  anulado: boolean;
  creadoEn: number;
};

/** R4/S12: demorado si no está listo/entregado ni anulado y pasó estrictamente el límite. */
export function esDemorado(item: ItemDemorable, ahora: number, demoraMinutos: number): boolean {
  if (item.anulado) return false;
  if (item.estadoPreparacion === "listo" || item.estadoPreparacion === "entregado") return false;
  return ahora - item.creadoEn > demoraMinutos * 60_000;
}

/** Minutos enteros transcurridos desde `creadoEn` (nunca negativos). */
export function minutosTranscurridos(creadoEn: number, ahora: number): number {
  return Math.max(0, Math.floor((ahora - creadoEn) / 60_000));
}

/**
 * S5: ids que aparecen en la cola y no estaban en la lectura anterior. Con `previos`
 * en null (primera carga o cambio de sector) no hay ninguno nuevo.
 */
export function pedidosNuevos(previos: ReadonlySet<string> | null, actuales: readonly string[]): string[] {
  if (previos === null) return [];
  return actuales.filter((id) => !previos.has(id));
}

/** "hace 5 min" bajo una hora; desde 60 min "hace 2 h" o "hace 20 h 51 min". Compartido con el panel de take away. */
export function haceMinutos(minutos: number): string {
  if (minutos < 60) return `hace ${minutos} min`;
  const h = Math.floor(minutos / 60);
  const resto = minutos % 60;
  return resto === 0 ? `hace ${h} h` : `hace ${h} h ${resto} min`;
}
