/** Ids con el elemento `indice` movido `delta` lugares; `null` si no se puede mover (extremo). */
export function mover<T>(ids: readonly T[], indice: number, delta: -1 | 1): T[] | null {
  const destino = indice + delta;
  if (indice < 0 || indice >= ids.length || destino < 0 || destino >= ids.length) return null;
  const copia = [...ids];
  [copia[indice], copia[destino]] = [copia[destino]!, copia[indice]!];
  return copia;
}
