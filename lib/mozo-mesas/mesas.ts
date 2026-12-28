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

/** Grupos por sector (orden alfabético); las mesas sin sector van al final. Dentro de cada grupo, por número. */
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

/** Filtros del tablero de mesas (computadora). `avisos`: hay algo para hacer en la mesa. */
export const FILTROS_MESAS = ["todas", "avisos", "ocupadas", "libres"] as const;
export type FiltroMesas = (typeof FILTROS_MESAS)[number];

type Filtrable = { sesion: { listos: number; llamadosMotivos: readonly unknown[] } | null };

/** La mesa pide atención: hay pedidos listos o un llamado sin atender. */
export const tieneAvisos = ({ sesion: s }: Filtrable): boolean => s !== null && (s.listos > 0 || s.llamadosMotivos.length > 0);

const PASA: Record<FiltroMesas, (m: Filtrable) => boolean> = {
  todas: () => true,
  avisos: tieneAvisos,
  ocupadas: (m) => m.sesion !== null,
  libres: (m) => m.sesion === null,
};

export const filtrarMesas = <T extends Filtrable>(mesas: readonly T[], filtro: FiltroMesas): T[] => mesas.filter(PASA[filtro]);

/** "menos de 1 min", "5 min", "1 h", "2 h 15 min". */
export function tiempoAbierta(abiertaEn: number, ahora: number): string {
  const min = Math.max(0, Math.floor((ahora - abiertaEn) / 60_000));
  if (min < 1) return "menos de 1 min";
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const resto = min % 60;
  return resto === 0 ? `${h} h` : `${h} h ${resto} min`;
}
