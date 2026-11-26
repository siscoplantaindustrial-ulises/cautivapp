"use client";

import { useCallback, useSyncExternalStore } from "react";
import { guardarPagoEnCurso, leerPagoEnCurso, olvidarPagoEnCurso, type AlmacenPago } from "@/lib/pago-mesa/pago-mesa";

const EVENTO = "pago-mesa:cambio";

function almacen(): AlmacenPago | null {
  try {
    return window.sessionStorage;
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

/** The payment this device started for the table: it survives the trip to Mercado Pago and back (back URL = /mesa). */
export function usePagoEnCurso(qrId: string): { pagoId: string | null; guardar: (id: string) => void; olvidar: () => void } {
  const pagoId = useSyncExternalStore(
    suscribir,
    () => {
      const a = almacen();
      return a === null ? null : leerPagoEnCurso(a, qrId);
    },
    () => null,
  );
  const guardar = useCallback(
    (id: string) => {
      const a = almacen();
      if (a !== null) guardarPagoEnCurso(a, qrId, id);
      window.dispatchEvent(new Event(EVENTO));
    },
    [qrId],
  );
  const olvidar = useCallback(() => {
    const a = almacen();
    if (a !== null) olvidarPagoEnCurso(a, qrId);
    window.dispatchEvent(new Event(EVENTO));
  }, [qrId]);
  return { pagoId, guardar, olvidar };
}
