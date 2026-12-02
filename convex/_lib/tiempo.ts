/**
 * Time of the bar (S5, R6): the "day" of the bar ends at `cierreDia` in the bar's
 * time zone, not at midnight and not in the server's zone. Pure functions, `Intl` only
 * (same approach as `lib/clima.ts`), so they are testable with plain numbers.
 */

/** `agotadoHasta` value of "hasta nuevo aviso": never expires on its own. */
export const SIN_VENCIMIENTO = Number.MAX_SAFE_INTEGER;

type Wall = { y: number; m: number; d: number; h: number; mi: number; s: number };

/** Wall-clock reading of an instant in the zone. */
export function wallClock(ms: number, zonaHoraria: string): Wall {
  const out = { y: 0, m: 0, d: 0, h: 0, mi: 0, s: 0 };
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zonaHoraria,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(ms));
  for (const p of parts) {
    const n = Number(p.value);
    if (p.type === "year") out.y = n;
    if (p.type === "month") out.m = n;
    if (p.type === "day") out.d = n;
    if (p.type === "hour") out.h = n % 24;
    if (p.type === "minute") out.mi = n;
    if (p.type === "second") out.s = n;
  }
  return out;
}

/** Offset of the zone from UTC (ms) at an instant. */
function offsetAt(ms: number, zonaHoraria: string): number {
  const w = wallClock(ms, zonaHoraria);
  const base = Math.floor(ms / 1000) * 1000;
  return Date.UTC(w.y, w.m - 1, w.d, w.h, w.mi, w.s) - base;
}

/** UTC instant of a wall-clock time in the zone (two passes handle the DST edge). */
export function wallToUtc(y: number, m: number, d: number, h: number, mi: number, zonaHoraria: string): number {
  const guess = Date.UTC(y, m - 1, d, h, mi);
  const first = guess - offsetAt(guess, zonaHoraria);
  return guess - offsetAt(first, zonaHoraria);
}

/**
 * The next instant, strictly after `nowMs`, at which the bar's clock reads `cierreDia`
 * ("HH:MM"). At exactly the closing time the answer is the next day's.
 */
export function proximoCierre(nowMs: number, zonaHoraria: string, cierreDia: string): number {
  const h = Number(cierreDia.slice(0, 2));
  const mi = Number(cierreDia.slice(3, 5));
  const w = wallClock(nowMs, zonaHoraria);
  const today = wallToUtc(w.y, w.m, w.d, h, mi, zonaHoraria);
  if (today > nowMs) return today;
  const next = new Date(Date.UTC(w.y, w.m - 1, w.d + 1));
  return wallToUtc(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate(), h, mi, zonaHoraria);
}

/** S5: available when `agotadoHasta` is unset or not in the future. */
export function estaDisponible(product: { agotadoHasta?: number }, nowMs: number): boolean {
  return product.agotadoHasta === undefined || product.agotadoHasta <= nowMs;
}
