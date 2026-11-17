const YMD = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Parses "YYYY-MM-DD" (what `<input type="date">` gives); `null` if empty or not a real day. */
function aDia(ymd: string | undefined): { y: number; m: number; d: number } | null {
  const hit = ymd === undefined ? null : YMD.exec(ymd);
  if (!hit) return null;
  const [y, m, d] = [Number(hit[1]), Number(hit[2]), Number(hit[3])];
  const check = new Date(Date.UTC(y, m - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) return null;
  return { y, m, d };
}

/** Milliseconds the zone is ahead of UTC at the given instant. */
function desfase(ms: number, zona: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zona,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(ms));
  const n = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const local = Date.UTC(n("year"), n("month") - 1, n("day"), n("hour") % 24, n("minute"), n("second"));
  return local - Math.floor(ms / 1000) * 1000;
}

/** The instant (ms) at which the given day starts on the clock of `zona`. */
function inicioDelDia(y: number, m: number, d: number, zona: string): number {
  const utc = Date.UTC(y, m - 1, d);
  const primero = utc - desfase(utc, zona);
  return utc - desfase(primero, zona);
}

export interface RangoFechas {
  desde?: number;
  hasta?: number;
  /** Both ends given and `desde` falls after `hasta`: the server would refuse it. */
  invalido: boolean;
}

/**
 * Converts the filter's calendar days into the inclusive ms range `audit:list`
 * expects: `desde` is the first millisecond of that day and `hasta` the last one,
 * both on the clock of the bar's time zone (never the device's). Empty or malformed
 * days leave that end open.
 */
export function rangoDeFechas(desde: string | undefined, hasta: string | undefined, zona: string): RangoFechas {
  const d = aDia(desde);
  const h = aDia(hasta);
  const out: RangoFechas = { invalido: false };
  if (d) out.desde = inicioDelDia(d.y, d.m, d.d, zona);
  if (h) out.hasta = inicioDelDia(h.y, h.m, h.d + 1, zona) - 1;
  out.invalido = out.desde !== undefined && out.hasta !== undefined && out.desde > out.hasta;
  return out;
}
