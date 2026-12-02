/**
 * Length of a text as the person sees it: Unicode code points, not UTF-16 units, so an
 * emoji counts as 1 (blindaje-qa C9-C11). UI counters and `maxLength` mirror this.
 */
export function largoVisible(texto: string): number {
  return [...texto].length;
}
