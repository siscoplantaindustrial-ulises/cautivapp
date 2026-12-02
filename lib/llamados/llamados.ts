import { MOTIVO_ROTULO, type Motivo } from "@/convex/_lib/llamados";

/** llamar-mozo S8: lógica pura de los llamados en Mis mesas. */

type Llamado = { motivo: Motivo; texto: string | null };

/** "Pedir la cuenta"; "Otro: una servilleta". */
export function motivoTexto(motivo: Motivo, texto: string | null): string {
  const rotulo = MOTIVO_ROTULO[motivo];
  return motivo === "otro" && texto ? `${rotulo}: ${texto}` : rotulo;
}

/** Una clave por llamado activo de cada mesa (el salón no expone ids de llamados). */
export function clavesLlamados(
  mesas: readonly { _id: string; sesion: { llamadosMotivos: readonly Llamado[] } | null }[],
): Set<string> {
  const claves = new Set<string>();
  for (const m of mesas) {
    for (const l of m.sesion?.llamadosMotivos ?? []) claves.add(`${m._id}|${l.motivo}|${l.texto ?? ""}`);
  }
  return claves;
}

/**
 * S8: cuántos llamados activos no estaban en la lectura anterior (los que hacen sonar).
 * Con `previas` en null (primera carga) no hay ninguno. Un "Voy" que cierra llamados no suena;
 * el mismo motivo vuelto a llamar después de un "Voy" sí, porque dejó de estar en `previas`.
 */
export function llamadosNuevos(previas: ReadonlySet<string> | null, actuales: ReadonlySet<string>): number {
  if (previas === null) return 0;
  let n = 0;
  for (const c of actuales) if (!previas.has(c)) n++;
  return n;
}
