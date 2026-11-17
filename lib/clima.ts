import type { Clima } from "@/bars";

export type { Clima };

export interface ClimaConfig {
  /** IANA zone of the tenant. Never the device's. */
  zonaHoraria: string;
  /** "HH:MM" local start of each clima. */
  dia: string;
  noche: string;
}

/**
 * Self-contained on purpose: it is serialized into the pre-paint inline script,
 * so it must not reference anything outside its own body.
 */
function calcularClima(nowMs: number, cfg: ClimaConfig): Clima {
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

/** The clima is always automatic: día/noche by the tenant's clock. */
export function climaAutomatico(now: Date, cfg: ClimaConfig): Clima {
  return calcularClima(now.getTime(), cfg);
}

/** Inline `<head>` script: sets `data-clima` on <html> before the first paint. */
export function climaScript(cfg: ClimaConfig): string {
  return `(function(){var calcular=${calcularClima.toString()};
document.documentElement.setAttribute("data-clima",calcular(new Date().getTime(),${JSON.stringify(cfg)}));})()`;
}
