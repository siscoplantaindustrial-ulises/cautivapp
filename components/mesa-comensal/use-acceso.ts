"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import {
  CLAVE_ACCESO,
  borrarAcceso,
  dispositivoDe,
  guardarAcceso,
  leerAcceso,
  nuevoDispositivo,
  type Acceso,
} from "@/lib/mesa-comensal/acceso";
import { borrarSoy } from "@/lib/mesa-comensal/soy";
import { olvidarPagoEnCurso } from "@/lib/pago-mesa/pago-mesa";

const EVENTO = "mesa:acceso-cambio";

function almacen(): Storage | null {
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

const crudo = () => almacen()?.getItem(CLAVE_ACCESO) ?? "";
const crudoServidor = () => null;

/** The access stored on this device. `cargado` is false until the browser storage can be read. */
export function useAcceso(): { acceso: Acceso | null; cargado: boolean; guardar: (a: Acceso) => void; borrar: () => void } {
  const raw = useSyncExternalStore(suscribir, crudo, crudoServidor);
  const acceso = useMemo(
    () => (raw === null || raw === "" ? null : leerAcceso({ getItem: () => raw, setItem: () => {}, removeItem: () => {} })),
    [raw],
  );
  const guardar = useCallback((a: Acceso) => {
    guardarAcceso(almacen(), a);
    window.dispatchEvent(new Event(EVENTO));
  }, []);
  // Everything this phone kept about the table goes with the access: who the diner was and the payment they started.
  const borrar = useCallback(() => {
    const local = almacen();
    const qrId = leerAcceso(local)?.qrId;
    if (qrId !== undefined) {
      if (local !== null) borrarSoy(local, qrId);
      try {
        olvidarPagoEnCurso(window.sessionStorage, qrId);
      } catch {
        /* storage unavailable: nothing was kept */
      }
    }
    borrarAcceso(local);
    window.dispatchEvent(new Event(EVENTO));
  }, []);
  return { acceso, cargado: raw !== null, guardar, borrar };
}

/** This browser's device id (S11), created on first use. */
export function dispositivoActual(): string {
  return dispositivoDe(almacen(), nuevoDispositivo);
}
