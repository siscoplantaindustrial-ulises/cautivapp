"use client";

import type { ReactNode } from "react";
import { useAvisoConexion } from "./use-aviso-conexion";

/** Global "sin conexión" banner for staff screens (mozo, cocina, panel). */
export function ConnectionBanner({ titulo, detalle }: { titulo: string; detalle: ReactNode }) {
  const avisar = useAvisoConexion();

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
