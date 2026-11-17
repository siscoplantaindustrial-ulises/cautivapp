"use client";

import { useEffect, useSyncExternalStore } from "react";
import { CLIMA_STORAGE_KEY, modoDesdeStorage, resolverClima, type ClimaConfig, type ModoClima } from "@/lib/clima";

interface Labels {
  titulo: string;
  automatico: string;
  dia: string;
  noche: string;
}

const MINUTO = 60_000;

/** The <html data-clima-modo> attribute, set before paint by the inline script, is the source of truth. */
function suscribir(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-clima-modo"] });
  return () => observer.disconnect();
}
const leerModo = (): ModoClima => modoDesdeStorage(document.documentElement.getAttribute("data-clima-modo"));
const modoServidor = (): ModoClima => "auto";

function aplicar(modo: ModoClima, config: ClimaConfig) {
  const root = document.documentElement;
  root.setAttribute("data-clima", resolverClima(modo === "auto" ? null : modo, new Date(), config));
  root.setAttribute("data-clima-modo", modo);
}

/**
 * Lets the user pin día/noche or leave it automatic. The choice persists in
 * localStorage; in automatic mode the clima follows the tenant clock live.
 */
export function ClimaToggle({ config, labels }: { config: ClimaConfig; labels: Labels }) {
  const modo = useSyncExternalStore(suscribir, leerModo, modoServidor);

  useEffect(() => {
    if (modo !== "auto") return;
    const timer = window.setInterval(() => aplicar("auto", config), MINUTO);
    return () => window.clearInterval(timer);
  }, [modo, config]);

  function elegir(nuevo: ModoClima) {
    try {
      if (nuevo === "auto") localStorage.removeItem(CLIMA_STORAGE_KEY);
      else localStorage.setItem(CLIMA_STORAGE_KEY, nuevo);
    } catch {
      // Storage unavailable (private mode): the choice lasts for this visit only.
    }
    aplicar(nuevo, config);
  }

  const opciones: Array<[ModoClima, string]> = [
    ["auto", labels.automatico],
    ["dia", labels.dia],
    ["noche", labels.noche],
  ];

  return (
    <div
      role="radiogroup"
      aria-label={labels.titulo}
      className="inline-flex rounded-full border border-rule bg-surface/60 p-0.5 text-sm"
    >
      {opciones.map(([valor, label]) => (
        <button
          key={valor}
          type="button"
          role="radio"
          aria-checked={modo === valor}
          onClick={() => elegir(valor)}
          className="min-h-11 rounded-full px-3 font-semibold text-text-muted transition-colors aria-checked:bg-primary aria-checked:text-on-primary"
        >
          {label}
        </button>
      ))}
    </div>
  );
}
