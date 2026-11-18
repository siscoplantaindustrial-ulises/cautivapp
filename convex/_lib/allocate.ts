import { accessError } from "./errors";

// No BigInt literals: the app tsconfig targets ES2017 (Next.js default).
const CERO = BigInt(0);
const UNO = BigInt(1);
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
  const suma = pesos.reduce((a, b) => a + BigInt(b), CERO);
  if (suma === CERO) {
    if (total === 0) return pesos.map(() => 0);
    throw accessError("INVALID_INPUT");
  }
  const t = BigInt(total);
  const partes = pesos.map((peso, i) => {
    const exacto = t * BigInt(peso);
    return { i, base: exacto / suma, resto: exacto % suma };
  });
  let faltan = t - partes.reduce((a, p) => a + p.base, CERO);
  const porResto = [...partes].sort((a, b) => (a.resto === b.resto ? a.i - b.i : a.resto > b.resto ? -1 : 1));
  for (const parte of porResto) {
    if (faltan === CERO) break;
    parte.base += UNO;
    faltan -= UNO;
  }
  return partes.map((p) => Number(p.base));
}
