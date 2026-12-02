import type { DatabaseReader } from "../_generated/server";
import { proximoCierre, wallClock, wallToUtc } from "./tiempo";

/**
 * Take away settings and pickup rules (docs/features/take-away.md, S4, S9, R1).
 * The horario is a list of franjas per day of the week (`dia` 0 = domingo … 6 = sábado,
 * `desde`/`hasta` "HH:MM" in the bar's zone); a franja whose `hasta` is not after its
 * `desde` ends on the next calendar day. Pure functions except `getTakeAway`.
 */
export type Franja = { dia: number; desde: string; hasta: string };
export type TakeAway = { horario: Franja[]; pausado: boolean; preparacionMinutos: number; anticipacionMinutos: number };
export type Retiro = { tipo: "lo_antes_posible" } | { tipo: "franja"; en: number };

/** L2: no horario until the bar sets one (closed), 20 min preparación and anticipación. */
export const DEFAULT_TAKE_AWAY: TakeAway = { horario: [], pausado: false, preparacionMinutos: 20, anticipacionMinutos: 20 };

/** L2: pickup franjas are offered every 15 minutes. */
export const PASO_FRANJA_MS = 15 * 60_000;
const MINUTO_MS = 60_000;
const MINUTOS_MAX = 240;
/** blindaje-qa P2: 7 days with a few franjas each; far above any real horario. */
export const FRANJAS_MAX = 50;

export const MENSAJES_TAKE_AWAY = {
  pausado: "El take away está pausado. Probá en un rato.",
  cerrado: "El take away está cerrado en este horario.",
  sinTiempo: "Con la demora de preparación el pedido saldría después del cierre. Probá mañana o elegí otro horario.",
  franjaInvalida: "Elegí una franja de retiro válida.",
  horarioRepetido: "Revisá el horario: hay franjas repetidas.",
  horarioLargo: `El horario puede tener hasta ${FRANJAS_MAX} franjas.`,
  horarioInvalido: "Revisá el horario: cada franja necesita día y horas válidas (HH:MM) distintas.",
  minutosInvalidos: "Los minutos tienen que ser un número entero entre 1 y 240.",
} as const;

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

function minutosValidos(n: number): boolean {
  return Number.isSafeInteger(n) && n >= 1 && n <= MINUTOS_MAX;
}

/** Error message for an invalid configuration, or null when it is valid. */
export function validarConfigTakeAway(c: Pick<TakeAway, "horario" | "preparacionMinutos" | "anticipacionMinutos">): string | null {
  if (c.horario.length > FRANJAS_MAX) return MENSAJES_TAKE_AWAY.horarioLargo;
  for (const f of c.horario) {
    const ok = Number.isSafeInteger(f.dia) && f.dia >= 0 && f.dia <= 6 && HORA.test(f.desde) && HORA.test(f.hasta) && f.desde !== f.hasta;
    if (!ok) return MENSAJES_TAKE_AWAY.horarioInvalido;
  }
  const vistas = new Set(c.horario.map((f) => `${f.dia}|${f.desde}|${f.hasta}`));
  if (vistas.size !== c.horario.length) return MENSAJES_TAKE_AWAY.horarioRepetido;
  if (!minutosValidos(c.preparacionMinutos) || !minutosValidos(c.anticipacionMinutos)) return MENSAJES_TAKE_AWAY.minutosInvalidos;
  return null;
}

function fechaMas(y: number, m: number, d: number, dias: number): [number, number, number] {
  const dt = new Date(Date.UTC(y, m - 1, d + dias));
  return [dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate()];
}

function enZona(y: number, m: number, d: number, hora: string, zona: string): number {
  return wallToUtc(y, m, d, Number(hora.slice(0, 2)), Number(hora.slice(3, 5)), zona);
}

/** Open intervals [inicio, fin) of the horario that overlap [desdeMs, hastaMs). */
function intervalos(desdeMs: number, hastaMs: number, zona: string, horario: Franja[]): Array<[number, number]> {
  const a = wallClock(desdeMs, zona);
  const b = wallClock(hastaMs, zona);
  const dias = Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86_400_000);
  const out: Array<[number, number]> = [];
  // Start one day earlier: yesterday's franja may run past midnight.
  for (let k = -1; k <= dias; k++) {
    const [y, m, d] = fechaMas(a.y, a.m, a.d, k);
    const dia = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    for (const f of horario) {
      if (f.dia !== dia) continue;
      const inicio = enZona(y, m, d, f.desde, zona);
      const [y2, m2, d2] = f.hasta > f.desde ? [y, m, d] : fechaMas(y, m, d, 1);
      const fin = enZona(y2, m2, d2, f.hasta, zona);
      if (fin > desdeMs && inicio < hastaMs) out.push([inicio, fin]);
    }
  }
  return out;
}

/** S4: whether the instant falls inside a franja of the horario. */
export function abiertoEn(ms: number, zona: string, horario: Franja[]): boolean {
  return intervalos(ms, ms + 1, zona, horario).some(([inicio, fin]) => inicio <= ms && ms < fin);
}

/**
 * S4: pickup times offered now: every 15 minutes, from now + anticipación, inside the
 * horario and before the end of the bar's day. Nothing while paused or closed (R1).
 */
export function franjasDeRetiro(nowMs: number, zona: string, cierreDia: string, cfg: TakeAway): number[] {
  if (cfg.pausado || !abiertoEn(nowMs, zona, cfg.horario)) return [];
  const desde = nowMs + cfg.anticipacionMinutos * MINUTO_MS;
  const hasta = proximoCierre(nowMs, zona, cierreDia);
  const out = new Set<number>();
  for (const [inicio, fin] of intervalos(desde, hasta, zona, cfg.horario)) {
    const tope = Math.min(fin, hasta);
    for (let s = Math.ceil(Math.max(inicio, desde) / PASO_FRANJA_MS) * PASO_FRANJA_MS; s < tope; s += PASO_FRANJA_MS) out.add(s);
  }
  return [...out].sort((x, y) => x - y);
}

/** S4 R1: the pickup instant of a confirmation, or the reason it cannot be confirmed. */
export function resolverRetiro(
  nowMs: number,
  zona: string,
  cierreDia: string,
  cfg: TakeAway,
  retiro: Retiro,
): { ok: true; retiroEn: number } | { ok: false; mensaje: string } {
  if (cfg.pausado) return { ok: false, mensaje: MENSAJES_TAKE_AWAY.pausado };
  if (!abiertoEn(nowMs, zona, cfg.horario)) return { ok: false, mensaje: MENSAJES_TAKE_AWAY.cerrado };
  if (retiro.tipo === "lo_antes_posible") {
    const retiroEn = nowMs + cfg.preparacionMinutos * MINUTO_MS;
    // C5: never promise a pickup when the bar is already closed (or the day is over) by then.
    if (!abiertoEn(retiroEn, zona, cfg.horario) || retiroEn >= proximoCierre(nowMs, zona, cierreDia)) {
      return { ok: false, mensaje: MENSAJES_TAKE_AWAY.sinTiempo };
    }
    return { ok: true, retiroEn };
  }
  if (franjasDeRetiro(nowMs, zona, cierreDia, cfg).includes(retiro.en)) return { ok: true, retiroEn: retiro.en };
  return { ok: false, mensaje: MENSAJES_TAKE_AWAY.franjaInvalida };
}

/** The stored take away settings, or the defaults when there is no row or field. */
export async function getTakeAway(ctx: { db: DatabaseReader }): Promise<TakeAway> {
  const row = await ctx.db.query("configuracion").first();
  const t = row?.takeAway;
  if (t === undefined) return { ...DEFAULT_TAKE_AWAY, horario: [] };
  return {
    horario: t.horario,
    pausado: t.pausado,
    preparacionMinutos: minutosValidos(t.preparacionMinutos) ? t.preparacionMinutos : DEFAULT_TAKE_AWAY.preparacionMinutos,
    anticipacionMinutos: minutosValidos(t.anticipacionMinutos) ? t.anticipacionMinutos : DEFAULT_TAKE_AWAY.anticipacionMinutos,
  };
}
