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

/** Global "sin conexión" banner for staff screens (mozo, cocina, panel). */
export function ConnectionBanner({ titulo, detalle }: { titulo: string; detalle: string }) {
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

  const avisar = hayQueAvisar({
    navegadorOnline,
    socketConectado: isWebSocketConnected,
    algunaVezConecto: hasEverConnected,
    msDesdeInicio: graciaCumplida ? GRACIA_MS : 0,
  });

  return (
    <div role="status" aria-live="assertive" className="sticky top-0 z-50">
      {avisar && (
        <p className="flex min-h-12 items-center justify-center gap-3 bg-danger px-4 py-2 text-center text-bg">
          <strong className="cartel text-xl whitespace-nowrap">{titulo}</strong>
          <span className="text-sm font-medium">{detalle}</span>
        </p>
      )}
    </div>
  );
}
