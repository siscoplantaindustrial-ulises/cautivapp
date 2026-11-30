/** Lógica pura de la reserva de la mesa y el beneficio del anfitrión en la pantalla del mozo (reservas S6 S10). */

export const PRESENTES_MIN = 5;
const PRESENTES_MAX = 50;

export const personasTexto = (n: number) => `${n} ${n === 1 ? "persona" : "personas"}`;

/** Presentes escritos por el mozo: un entero de 5 a 50, o null (el servidor decide igual). */
export function presentesValidos(texto: string): number | null {
  if (!/^\d{1,3}$/.test(texto.trim())) return null;
  const n = Number(texto);
  return n >= PRESENTES_MIN && n <= PRESENTES_MAX ? n : null;
}

/** Alterna un ítem en la selección conservando el orden en que se marcaron. */
export function alternarItem(elegidos: readonly string[], id: string): string[] {
  return elegidos.includes(id) ? elegidos.filter((x) => x !== id) : [...elegidos, id];
}
