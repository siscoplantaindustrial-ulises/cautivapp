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
  const borrar = useCallback(() => {
    borrarAcceso(almacen());
    window.dispatchEvent(new Event(EVENTO));
  }, []);
  return { acceso, cargado: raw !== null, guardar, borrar };
}

/** This browser's device id (S11), created on first use. */
export function dispositivoActual(): string {
  return dispositivoDe(almacen(), nuevoDispositivo);
}
