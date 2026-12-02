"use client";

import { useCallback, useSyncExternalStore } from "react";
import { borrarSoy, guardarSoy, leerSoy, type AlmacenSoy } from "@/lib/mesa-comensal/soy";

const EVENTO = "mesa:soy-cambio";

function almacen(): AlmacenSoy | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function suscribir(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener(EVENTO, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(EVENTO, cb);
  };
}

/**
 * pago-por-items T4: «Soy …», remembered on this device per access. A convenience only (it preselects a name): it is never
 * sent as identity. The caller checks it against the people still on the table (`soyVigente`).
 */
export function useSoy(qrId: string): { soy: string | null; elegir: (personaId: string | null) => void } {
  const soy = useSyncExternalStore(
    suscribir,
    () => {
      const a = almacen();
      return a === null ? null : leerSoy(a, qrId);
    },
    () => null,
  );
  const elegir = useCallback(
    (personaId: string | null) => {
      const a = almacen();
      if (a !== null) {
        if (personaId === null) borrarSoy(a, qrId);
        else guardarSoy(a, qrId, personaId);
      }
      window.dispatchEvent(new Event(EVENTO));
    },
    [qrId],
  );
  return { soy, elegir };
}
