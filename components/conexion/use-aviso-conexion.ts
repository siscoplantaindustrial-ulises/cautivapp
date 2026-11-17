"use client";

import { useConvexConnectionState } from "convex/react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { GRACIA_MS, hayQueAvisar } from "@/lib/conexion";

function suscribirOnline(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

/** Whether the screen must tell the user there is no connection (ADR-005 grace included). */
export function useAvisoConexion(): boolean {
  const navegadorOnline = useSyncExternalStore(
    suscribirOnline,
    () => navigator.onLine,
    () => true,
  );
  const { isWebSocketConnected, hasEverConnected } = useConvexConnectionState();
  const [graciaCumplida, setGraciaCumplida] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setGraciaCumplida(true), GRACIA_MS);
    return () => window.clearTimeout(timer);
  }, []);

  return hayQueAvisar({
    navegadorOnline,
    socketConectado: isWebSocketConnected,
    algunaVezConecto: hasEverConnected,
    msDesdeInicio: graciaCumplida ? GRACIA_MS : 0,
  });
}
