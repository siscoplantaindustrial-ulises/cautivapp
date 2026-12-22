"use client";

import { useConvexConnectionState } from "convex/react";
import { useSyncExternalStore } from "react";
import { GRACIA_MS, hayQueAvisar } from "@/lib/conexion";

function suscribirOnline(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

/* The grace counts once for the page, not for each component: a screen opened later without connection knows it at once. */
let graciaCumplida = false;
let contando = false;
const alCumplir = new Set<() => void>();

function suscribirGracia(onChange: () => void) {
  alCumplir.add(onChange);
  if (!contando) {
    contando = true;
    window.setTimeout(() => {
      graciaCumplida = true;
      for (const f of alCumplir) f();
    }, GRACIA_MS);
  }
  return () => {
    alCumplir.delete(onChange);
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
  const cumplida = useSyncExternalStore(
    suscribirGracia,
    () => graciaCumplida,
    () => false,
  );

  return hayQueAvisar({
    navegadorOnline,
    socketConectado: isWebSocketConnected,
    algunaVezConecto: hasEverConnected,
    msDesdeInicio: cumplida ? GRACIA_MS : 0,
  });
}
