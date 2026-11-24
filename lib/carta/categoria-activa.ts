/**
 * Which category pill is active while scrolling the carta (owner decision, 24/11/2026:
 * the pills follow the scroll).
 *
 * @param tops    top of each category section relative to the viewport, in page order
 * @param linea   where the sticky pill bar ends: a section is "current" once its top passes it
 * @param alFinal the page is scrolled to the bottom, so the last category wins even if short
 * @returns the index of the active category, or null when there are none
 */
export function categoriaActiva(tops: readonly number[], linea: number, alFinal: boolean): number | null {
  if (tops.length === 0) return null;
  if (alFinal) return tops.length - 1;
  let activa = 0;
  tops.forEach((top, i) => {
    if (top <= linea) activa = i;
  });
  return activa;
}
