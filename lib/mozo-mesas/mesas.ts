/** Lógica pura de la pantalla `/mozo` (Mis mesas). */

/** Mensaje del backend cuando la mesa tiene saldo pendiente (R10). */
export const MENSAJE_SALDO_PENDIENTE = "La mesa tiene saldo pendiente: indicá el motivo para cerrarla.";

export function esSaldoPendiente(mensaje: string): boolean {
  return mensaje === MENSAJE_SALDO_PENDIENTE;
}

export interface Grupo<T> {
  nombre: string;
  mesas: T[];
}

/** Grupos por sector (orden alfabético); las mesas sin sector van al final en su propio grupo. */
export function agruparPorSector<T extends { numero: number; sector: string | null }>(
  mesas: readonly T[],
  nombreSinSector: string,
): Grupo<T>[] {
  const porNombre = new Map<string, T[]>();
  const sin: T[] = [];
  for (const m of mesas) {
    if (m.sector === null) sin.push(m);
    else porNombre.set(m.sector, [...(porNombre.get(m.sector) ?? []), m]);
  }
  const orden = (a: T, b: T) => a.numero - b.numero;
  const grupos = [...porNombre.entries()]
    .sort(([a], [b]) => a.localeCompare(b, "es"))
    .map(([nombre, lista]) => ({ nombre, mesas: lista.sort(orden) }));
  if (sin.length > 0) grupos.push({ nombre: nombreSinSector, mesas: sin.sort(orden) });
  return grupos;
}

/** "menos de 1 min", "5 min", "1 h", "2 h 15 min". */
export function tiempoAbierta(abiertaEn: number, ahora: number): string {
  const min = Math.max(0, Math.floor((ahora - abiertaEn) / 60_000));
  if (min < 1) return "menos de 1 min";
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const resto = min % 60;
  return resto === 0 ? `${h} h` : `${h} h ${resto} min`;
}

export function estaBloqueada(bloqueadaHasta: number | null, ahora: number): boolean {
  return bloqueadaHasta !== null && bloqueadaHasta > ahora;
}
