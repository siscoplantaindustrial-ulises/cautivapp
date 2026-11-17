import type { Clima } from "@/bars";

export type { Clima };
/** What the user stored: a fixed clima, or nothing (automatic). */
export type ModoClima = Clima | "auto";

export interface ClimaConfig {
  /** IANA zone of the tenant. Never the device's. */
  zonaHoraria: string;
  /** "HH:MM" local start of each clima. */
  dia: string;
  noche: string;
}

export const CLIMA_STORAGE_KEY = "clima";

/**
 * Self-contained on purpose: it is serialized into the pre-paint inline script,
 * so it must not reference anything outside its own body.
 */
function calcularClima(nowMs: number, cfg: ClimaConfig, guardado: string | null): Clima {
  if (guardado === "dia" || guardado === "noche") return guardado;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: cfg.zonaHoraria,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(nowMs));
  let ahora = 0;
  for (const p of parts) {
    if (p.type === "hour") ahora += (Number(p.value) % 24) * 60;
    if (p.type === "minute") ahora += Number(p.value);
  }
  const aMinutos = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
  const dia = aMinutos(cfg.dia);
  const noche = aMinutos(cfg.noche);
  const esDia = dia <= noche ? ahora >= dia && ahora < noche : ahora >= dia || ahora < noche;
  return esDia ? "dia" : "noche";
}

export function climaAutomatico(now: Date, cfg: ClimaConfig): Clima {
  return calcularClima(now.getTime(), cfg, null);
}

export function resolverClima(guardado: string | null, now: Date, cfg: ClimaConfig): Clima {
  return calcularClima(now.getTime(), cfg, guardado);
}

export function modoDesdeStorage(guardado: string | null): ModoClima {
  return guardado === "dia" || guardado === "noche" ? guardado : "auto";
}

/**
 * Inline `<head>` script: sets `data-clima` (the clima to paint) and
 * `data-clima-modo` (auto | dia | noche) on <html> before the first paint.
 */
export function climaScript(cfg: ClimaConfig): string {
  return `(function(){var g=null;try{g=localStorage.getItem(${JSON.stringify(CLIMA_STORAGE_KEY)})}catch(e){}
var calcular=${calcularClima.toString()};
var r=document.documentElement;
r.setAttribute("data-clima",calcular(new Date().getTime(),${JSON.stringify(cfg)},g));
r.setAttribute("data-clima-modo",g==="dia"||g==="noche"?g:"auto");})()`;
}
