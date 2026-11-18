import { accessError } from "./errors";

const enteroNoNegativo = (n: number) => Number.isSafeInteger(n) && n >= 0;

/**
 * R4/§13 (pedidos-core): the ONLY place where an amount is split. Splits `total` cents
 * among `pesos` proportionally; every part is a whole cent and the parts add up to
 * exactly `total`. Largest remainder: each part gets the floor of its exact share and
 * the cents left over go one each to the largest remainders, ties by position.
 * Computed with BigInt so `total × peso` never loses precision.
 */
export function allocate(total: number, pesos: readonly number[]): number[] {
  if (pesos.length === 0 || !enteroNoNegativo(total) || !pesos.every(enteroNoNegativo)) {
    throw accessError("INVALID_INPUT");
  }
  const suma = pesos.reduce((a, b) => a + BigInt(b), 0n);
  if (suma === 0n) {
    if (total === 0) return pesos.map(() => 0);
    throw accessError("INVALID_INPUT");
  }
  const t = BigInt(total);
  const partes = pesos.map((peso, i) => {
    const exacto = t * BigInt(peso);
    return { i, base: exacto / suma, resto: exacto % suma };
  });
  let faltan = t - partes.reduce((a, p) => a + p.base, 0n);
  const porResto = [...partes].sort((a, b) => (a.resto === b.resto ? a.i - b.i : a.resto > b.resto ? -1 : 1));
  for (const parte of porResto) {
    if (faltan === 0n) break;
    parte.base += 1n;
    faltan -= 1n;
  }
  return partes.map((p) => Number(p.base));
}
