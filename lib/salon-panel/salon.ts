/** mesas-y-sesiones S1/S7: pure helpers of the panel's salon screen. */

export const NUMERO_MAX = 999;
export const MESAS_POR_ALTA_MAX = 100;

export const MSG_NUMEROS = {
  vacio: "Indicá el número de mesa o un rango, por ejemplo 1-15.",
  invalido: `Usá números enteros entre 1 y ${NUMERO_MAX}, por ejemplo 5 o 1-15.`,
  rangoInvertido: "En el rango, el primer número no puede ser mayor que el último.",
  demasiadas: `Podés crear hasta ${MESAS_POR_ALTA_MAX} mesas por vez.`,
} as const;

export type ResultadoNumeros = { ok: true; numeros: number[] } | { ok: false; error: string };

/** "5", "1-15" or a list "1, 3, 5-7" → sorted unique table numbers. */
export function parsearNumeros(texto: string): ResultadoNumeros {
  const partes = texto.split(",").map((p) => p.trim());
  if (partes.every((p) => p === "")) return { ok: false, error: MSG_NUMEROS.vacio };
  const set = new Set<number>();
  for (const parte of partes) {
    const m = /^(\d{1,4})(?:\s*-\s*(\d{1,4}))?$/.exec(parte);
    if (m === null) return { ok: false, error: MSG_NUMEROS.invalido };
    const desde = Number(m[1]);
    const hasta = m[2] === undefined ? desde : Number(m[2]);
    if (desde < 1 || hasta > NUMERO_MAX || desde > NUMERO_MAX) return { ok: false, error: MSG_NUMEROS.invalido };
    if (desde > hasta) return { ok: false, error: MSG_NUMEROS.rangoInvertido };
    if (hasta - desde + 1 > MESAS_POR_ALTA_MAX) return { ok: false, error: MSG_NUMEROS.demasiadas };
    for (let n = desde; n <= hasta; n++) set.add(n);
    if (set.size > MESAS_POR_ALTA_MAX) return { ok: false, error: MSG_NUMEROS.demasiadas };
  }
  return { ok: true, numeros: [...set].sort((a, b) => a - b) };
}

/** R1: the QR carries the random qrId, never the table number. */
export function urlDeMesa(origen: string, qrId: string): string {
  return `${origen}/m/${qrId}`;
}

/** Groups tables by sector name (alphabetical, "sin sector" last), each sorted by number. */
export function agruparPorSector<T extends { numero: number; sector: string | null }>(
  mesas: T[],
): { sector: string | null; mesas: T[] }[] {
  const mapa = new Map<string | null, T[]>();
  for (const m of mesas) mapa.set(m.sector, [...(mapa.get(m.sector) ?? []), m]);
  return [...mapa.entries()]
    .sort(([a], [b]) => (a === null ? 1 : b === null ? -1 : a.localeCompare(b, "es")))
    .map(([sector, lista]) => ({ sector, mesas: [...lista].sort((x, y) => x.numero - y.numero) }));
}
