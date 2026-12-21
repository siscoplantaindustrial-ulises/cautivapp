"use client";

import { useEffect, useState } from "react";
import { useAvisoConexion } from "@/components/conexion/use-aviso-conexion";
import { guardarClave, leerClave, olvidarDatos, useClaveLeida } from "@/lib/sin-conexion/almacen";
import { accesoVigente, CLAVE_ACCESO, CLAVE_ULTIMA, leerAcceso, leerUltima, type AccesoGuardado } from "@/lib/sin-conexion/acceso";

const CADA_MS = 30_000;
/** With connection back, how long the session has to restore by itself before the page is reloaded. */
const PACIENCIA_MS = 8000;
const CLAVE_RECARGA = "sinred:recarga";
const ENTRE_RECARGAS_MS = 60_000;

/** The clock is read only when there is something stored: never while prerendering. */
const leerVigente = (crudo: string | null): boolean => crudo !== null && accesoVigente(leerUltima(crudo), Date.now());

/**
 * modo-offline: the last person who used the waiter's screens on this device, only while the real session can not be
 * confirmed for lack of connection. `null` means the normal sign-in flow decides.
 */
export function useAccesoLocal(activo: boolean, confirmada: boolean): AccesoGuardado | null {
  const sinConexion = useAvisoConexion();
  const guardado = useClaveLeida(activo ? CLAVE_ACCESO : null, leerAcceso);
  const vigente = useClaveLeida(activo ? CLAVE_ULTIMA : null, leerVigente);
  const [local, setLocal] = useState(false);
  // Entered on a drop and kept until the session is confirmed: the screen must not come and go with the network.
  if (local && confirmada) setLocal(false);
  if (!local && !confirmada && sinConexion && guardado !== null && vigente) setLocal(true);

  // Opened without network, Clerk may never load on this page. Everything is on the device, so reloading loses nothing.
  useEffect(() => {
    if (!local || sinConexion) return;
    const id = window.setInterval(() => {
      const ultima = Number(window.sessionStorage.getItem(CLAVE_RECARGA) ?? 0);
      if (Date.now() - ultima < ENTRE_RECARGAS_MS) return;
      window.sessionStorage.setItem(CLAVE_RECARGA, String(Date.now()));
      window.location.reload();
    }, PACIENCIA_MS);
    return () => window.clearInterval(id);
  }, [local, sinConexion]);

  return local ? guardado : null;
}

/** With the session confirmed: remembers who it is and when it was last connected. Another person starts clean. */
export function useRecordarAcceso(acceso: AccesoGuardado | null) {
  const conectado = !useAvisoConexion();
  const crudo = acceso === null ? null : JSON.stringify(acceso);
  const userId = acceso?.userId ?? null;

  useEffect(() => {
    if (crudo === null) return;
    const antes = leerAcceso(leerClave(CLAVE_ACCESO));
    if (antes !== null && antes.userId !== userId) olvidarDatos();
    if (leerClave(CLAVE_ACCESO) !== crudo) guardarClave(CLAVE_ACCESO, crudo);
  }, [crudo, userId]);

  useEffect(() => {
    if (userId === null || !conectado) return;
    const anotar = () => guardarClave(CLAVE_ULTIMA, String(Date.now()));
    anotar();
    const id = window.setInterval(anotar, CADA_MS);
    return () => window.clearInterval(id);
  }, [userId, conectado]);
}
