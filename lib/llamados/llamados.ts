import { MOTIVO_ROTULO, type Motivo } from "@/convex/_lib/llamados";
import { hace } from "@/lib/mozo-mesas/mesas";

/** llamar-mozo S8: lógica pura de la pantalla Llamados del mozo. */

export type EstadoLlamado = "activo" | "en_camino" | "atendido" | "cancelado";

/** S3: qué botón ofrece cada estado. `activo` → Voy; `en_camino` → Atendido; los cerrados, ninguno. */
export function accionDe(estado: EstadoLlamado): "voy" | "atendido" | null {
  if (estado === "activo") return "voy";
  if (estado === "en_camino") return "atendido";
  return null;
}

/**
 * S8: ids de llamados `activo` que no estaban en la lectura anterior (los que hacen sonar).
 * Con `previos` en null (primera carga) no hay ninguno nuevo. Los `en_camino` no suenan: otro mozo ya respondió.
 */
export function llamadosNuevos(
  previos: ReadonlySet<string> | null,
  actuales: readonly { _id: string; estado: EstadoLlamado }[],
): string[] {
  if (previos === null) return [];
  return actuales.filter((c) => c.estado === "activo" && !previos.has(c._id)).map((c) => c._id);
}

/** "hace menos de 1 min", "hace 5 min"; un reloj atrasado no da negativos. */
export function tiempoDesde(desde: number, ahora: number): string {
  return hace(desde, Math.max(ahora, desde));
}

/** "Pedir la cuenta"; "Otro: una servilleta". */
export function motivoTexto(motivo: Motivo, texto: string | null): string {
  const rotulo = MOTIVO_ROTULO[motivo];
  return motivo === "otro" && texto ? `${rotulo}: ${texto}` : rotulo;
}

/** El más viejo primero (no muta la entrada). */
export function enOrden<T extends { creadoEn: number }>(llamados: readonly T[]): T[] {
  return [...llamados].sort((a, b) => a.creadoEn - b.creadoEn);
}

/** "Voy" perdido contra otro mozo: el servidor responde INVALID_TRANSITION. */
export function esTransicionInvalida(e: unknown): boolean {
  const data: unknown = (e as { data?: unknown } | null)?.data;
  return typeof data === "object" && data !== null && (data as { code?: unknown }).code === "INVALID_TRANSITION";
}
