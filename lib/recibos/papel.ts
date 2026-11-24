import type { Op } from "./pdf";

/**
 * recibo-pdf S1c: makes the receipt look really printed. Pure and deterministic per receipt
 * number: the paper floats on a background margin with serrated cut edges, a faint crumpled
 * texture, and worn ink (uneven strength and small specks of missing ink) that stays legible.
 * Coordinates are in points with the origin at the top-left of the page.
 */

/** Background margin around the paper. */
export const FONDO = 14;
/** Teeth of the cut edges (top and bottom). */
export const DIENTE = { ancho: 8, alto: 5 };
/** Ink strength (opacity) bounds: worn, never too faint to read (S13). */
export const TINTA_MIN = 0.72;
export const TINTA_MAX = 0.95;
/** Size of the crumple facets grid. */
const CELDA = 22;

export interface Faceta {
  puntos: [number, number][];
  /** A highlight (lighter) facet; otherwise a shadow. */
  luz: boolean;
  opacidad: number;
}

export interface Estetica {
  pagina: { ancho: number; alto: number };
  /** The paper body (without the teeth). Layout ops are relative to its top-left corner. */
  papel: { x: number; y: number; ancho: number; alto: number };
  /** Outline of the cut paper, as an SVG path in page coordinates. */
  contorno: string;
  facetas: Faceta[];
  /** Specks of missing ink, in page coordinates. */
  motas: { x: number; y: number; r: number }[];
  /** Ink strength for each layout op, in order. */
  tintas: number[];
}

/** mulberry32: small seeded PRNG so the same receipt always looks the same. */
function azar(semilla: number): () => number {
  let a = (semilla * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const n2 = (v: number) => Number(v.toFixed(2));

export function estetica(m: { ancho: number; alto: number; ops: Op[] }, semilla: number): Estetica {
  const rnd = azar(semilla);
  const papel = { x: FONDO, y: FONDO, ancho: m.ancho, alto: m.alto };
  const pagina = { ancho: m.ancho + 2 * FONDO, alto: m.alto + 2 * FONDO };

  // Cut outline: teeth outwards on the top edge (left to right) and the bottom edge (right to left).
  const dientes = Math.floor(papel.ancho / DIENTE.ancho);
  const w = papel.ancho / dientes;
  const arriba = papel.y;
  const abajo = papel.y + papel.alto;
  const tramos: string[] = [`M ${n2(papel.x)} ${arriba}`];
  for (let i = 0; i < dientes; i++) {
    tramos.push(`L ${n2(papel.x + i * w + w / 2)} ${arriba - DIENTE.alto}`, `L ${n2(papel.x + (i + 1) * w)} ${arriba}`);
  }
  tramos.push(`L ${n2(papel.x + papel.ancho)} ${abajo}`);
  for (let i = 0; i < dientes; i++) {
    const derecha = papel.x + papel.ancho;
    tramos.push(`L ${n2(derecha - i * w - w / 2)} ${abajo + DIENTE.alto}`, `L ${n2(derecha - (i + 1) * w)} ${abajo}`);
  }
  tramos.push("Z");

  // Crumples: a jittered grid over the sheet, two faint triangles per cell. Border points stay on the edges.
  const cols = Math.max(1, Math.round(papel.ancho / CELDA));
  const filas = Math.max(1, Math.round(papel.alto / CELDA));
  const grilla: [number, number][][] = [];
  for (let f = 0; f <= filas; f++) {
    const fila: [number, number][] = [];
    for (let c = 0; c <= cols; c++) {
      const borde = f === 0 || f === filas || c === 0 || c === cols;
      const jx = borde ? 0 : (rnd() - 0.5) * CELDA * 0.7;
      const jy = borde ? 0 : (rnd() - 0.5) * CELDA * 0.7;
      fila.push([n2(papel.x + (c * papel.ancho) / cols + jx), n2(papel.y + (f * papel.alto) / filas + jy)]);
    }
    grilla.push(fila);
  }
  const facetas: Faceta[] = [];
  const faceta = (puntos: [number, number][]) =>
    facetas.push({ puntos, luz: rnd() < 0.45, opacidad: n2(0.015 + rnd() * 0.055) });
  for (let f = 0; f < filas; f++) {
    for (let c = 0; c < cols; c++) {
      const [a, b, d, e] = [grilla[f][c], grilla[f][c + 1], grilla[f + 1][c], grilla[f + 1][c + 1]];
      if (rnd() < 0.5) {
        faceta([a, b, e]);
        faceta([a, e, d]);
      } else {
        faceta([a, b, d]);
        faceta([b, e, d]);
      }
    }
  }

  // Worn ink: a slow band, as a tired print head fades, plus noise per line.
  const fase = rnd() * Math.PI * 2;
  const tintas = m.ops.map((o) => {
    const banda = 0.5 + 0.5 * Math.sin(o.y / 57 + fase);
    const fuerza = Math.min(1, Math.max(0, 0.55 * banda + 0.45 * rnd()));
    return n2(TINTA_MIN + (TINTA_MAX - TINTA_MIN) * fuerza);
  });

  const motas: Estetica["motas"] = [];
  for (const o of m.ops) {
    if (o.t !== "texto") continue;
    const ancho = o.texto.length * o.size * 0.6;
    const cantidad = Math.floor(o.texto.length * 0.12 * rnd() * 2);
    for (let i = 0; i < cantidad; i++) {
      motas.push({
        x: n2(papel.x + o.x + rnd() * ancho),
        y: n2(papel.y + o.y - o.size * (0.1 + rnd() * 0.7)),
        r: n2(0.2 + rnd() * 0.4),
      });
    }
  }

  return { pagina, papel, contorno: tramos.join(" "), facetas, motas, tintas };
}
