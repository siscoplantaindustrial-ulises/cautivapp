import { alternarPersona } from "@/lib/cuenta/cuenta";

/**
 * pago-por-items S2 S3: view logic of the diner's «Pedidos» selector. Each item shows one chip per name plus «De todos»
 * (the empty set = split among everybody). One tap yields the full new set to send; the server keeps the guards.
 */

/** Id of the «De todos» chip (never a person id). */
export const TODOS = "todos";

/** The set an item gets after a tap: «De todos» clears it, a name is toggled in or out. */
export const conjuntoTrasToque = (actuales: readonly string[], toque: string): string[] => (toque === TODOS ? [] : alternarPersona(actuales, toque));

/** The chips shown as selected: «De todos» while the set is empty, otherwise the names in it. */
export const elegidasDeItem = (personaIds: readonly string[]): string[] => (personaIds.length === 0 ? [TODOS] : [...personaIds]);
