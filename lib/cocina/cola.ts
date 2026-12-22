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

/**
 * Junta las comandas de una misma mesa (misma sesión abierta) en un solo grupo. Recibe la cola
 * del más antiguo al más nuevo y conserva ese orden: cada mesa va en el lugar de su comanda más
 * antigua. Lo que no es de una mesa (take away, vianda) queda en un grupo propio.
 */
export function agruparPorMesa<P extends { _id: string; sessionId: string | null }>(
  pedidos: readonly P[],
): { clave: string; pedidos: P[] }[] {
  const grupos = new Map<string, P[]>();
  for (const p of pedidos) {
    const clave = p.sessionId ?? p._id;
    const grupo = grupos.get(clave);
    if (grupo) grupo.push(p);
    else grupos.set(clave, [p]);
  }
  return [...grupos].map(([clave, delGrupo]) => ({ clave, pedidos: delGrupo }));
}

/** "hace 5 min" bajo una hora; desde 60 min "hace 2 h" o "hace 20 h 51 min". Compartido con el panel de take away. */
export function haceMinutos(minutos: number): string {
  if (minutos < 60) return `hace ${minutos} min`;
  const h = Math.floor(minutos / 60);
  const resto = minutos % 60;
  return resto === 0 ? `hace ${h} h` : `hace ${h} h ${resto} min`;
}
