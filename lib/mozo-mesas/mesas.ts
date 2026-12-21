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

type ConPedidos = { numero: number; sesion: { pendientes: number } | null };

/** Cantidad de pedidos de ingreso pendientes de la mesa (0 si está libre). */
export const pedidosDe = (m: Pick<ConPedidos, "sesion">): number => m.sesion?.pendientes ?? 0;

/** Mesas con pedidos de ingreso pendientes, por número. */
export function mesasConPedidos<T extends ConPedidos>(mesas: readonly T[]): T[] {
  return mesas.filter((m) => pedidosDe(m) > 0).sort((a, b) => a.numero - b.numero);
}

/** Grupos por sector (orden alfabético); las mesas sin sector van al final. Dentro de cada grupo, primero las mesas con pedidos. */
export function agruparPorSector<T extends ConPedidos & { sector: string | null }>(
  mesas: readonly T[],
  nombreSinSector: string,
): Grupo<T>[] {
  const porNombre = new Map<string, T[]>();
  const sin: T[] = [];
  for (const m of mesas) {
    if (m.sector === null) sin.push(m);
    else porNombre.set(m.sector, [...(porNombre.get(m.sector) ?? []), m]);
  }
  const orden = (a: T, b: T) => Number(pedidosDe(b) > 0) - Number(pedidosDe(a) > 0) || a.numero - b.numero;
  const grupos = [...porNombre.entries()]
    .sort(([a], [b]) => a.localeCompare(b, "es"))
    .map(([nombre, lista]) => ({ nombre, mesas: lista.sort(orden) }));
  if (sin.length > 0) grupos.push({ nombre: nombreSinSector, mesas: sin.sort(orden) });
  return grupos;
}

/** Filtros del tablero de mesas (computadora). `avisos`: hay algo para hacer en la mesa. */
export const FILTROS_MESAS = ["todas", "avisos", "ocupadas", "libres"] as const;
export type FiltroMesas = (typeof FILTROS_MESAS)[number];

type Filtrable = { sesion: { pendientes: number; listos: number; llamadosMotivos: readonly unknown[] } | null };

/** La mesa pide atención: alguien quiere entrar, hay pedidos listos o un llamado sin atender. */
export const tieneAvisos = ({ sesion: s }: Filtrable): boolean => s !== null && (s.pendientes > 0 || s.listos > 0 || s.llamadosMotivos.length > 0);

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

/** "hace menos de 1 min", "hace 5 min". */
export function hace(desde: number, ahora: number): string {
  return `hace ${tiempoAbierta(desde, ahora)}`;
}
