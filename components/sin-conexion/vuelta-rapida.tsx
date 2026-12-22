"use client";

import { useEffect } from "react";
import { useAvisoConexion } from "@/components/conexion/use-aviso-conexion";

const CADA_MS = 3000;

/**
 * modo-offline: Convex spaces its retries up to 24 s, and a wifi that recovers its internet fires no `online` event.
 * While there is no connection this asks the server if it answers; when it does, `online` makes Convex reconnect at once.
 */
export function VueltaRapida() {
  const sinConexion = useAvisoConexion();
  useEffect(() => {
    const servidor = process.env.NEXT_PUBLIC_CONVEX_URL;
    if (!sinConexion || !servidor) return;
    const corte = new AbortController();
    let preguntando = false;
    const preguntar = async () => {
      if (preguntando) return;
      preguntando = true;
      try {
        // Any answer is enough, so it is not read. Without credentials or data.
        await fetch(`${servidor}/version`, { mode: "no-cors", cache: "no-store", credentials: "omit", signal: AbortSignal.any([corte.signal, AbortSignal.timeout(CADA_MS * 2)]) });
        if (!corte.signal.aborted) window.dispatchEvent(new Event("online"));
      } catch {
        // Still without connection.
      } finally {
        preguntando = false;
      }
    };
    const id = window.setInterval(() => void preguntar(), CADA_MS);
    return () => {
      window.clearInterval(id);
      corte.abort();
    };
  }, [sinConexion]);
  return null;
}
