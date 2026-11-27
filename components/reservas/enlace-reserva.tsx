"use client";

import { useState } from "react";
import type { BarCopy } from "@/bars";
import { botonPrincipal, botonSecundario } from "@/components/acceso/estilos";
import { rutaReserva, urlReserva } from "@/lib/reservas/reservar";

type Textos = BarCopy["reservas"]["detalle"];

/** S4: el enlace es la única forma de volver a la reserva; copiarlo (o compartirlo) tiene que ser un toque. */
export function EnlaceReserva({ token, t }: { token: string; t: Textos }) {
  const [estado, setEstado] = useState<"ok" | "error" | null>(null);
  const url = () => urlReserva(window.location.origin, token);
  const puedeCompartir = typeof navigator !== "undefined" && typeof navigator.share === "function";

  async function copiar() {
    try {
      await navigator.clipboard.writeText(url());
      setEstado("ok");
    } catch {
      setEstado("error");
    }
  }

  async function compartir() {
    try {
      await navigator.share({ title: t.titulo, url: url() });
    } catch {
      // El usuario cerró la hoja de compartir: no es un error.
    }
  }

  return (
    <div className="kraft flex flex-col gap-3 px-5 py-4">
      <p className="font-semibold">{t.guardaEnlace}</p>
      <p className="cifras rounded-xl bg-surface px-3 py-2 text-sm break-all select-all">{rutaReserva(token)}</p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <button type="button" className={`${botonPrincipal} min-h-14`} onClick={copiar}>
          {t.copiar}
        </button>
        {puedeCompartir && (
          <button type="button" className={`${botonSecundario} min-h-14`} onClick={compartir}>
            {t.compartir}
          </button>
        )}
      </div>
      {estado === "ok" && (
        <p role="status" className="font-semibold text-primary">
          {t.copiado}
        </p>
      )}
      {estado === "error" && (
        <p role="alert" className="font-semibold text-danger">
          {t.noCopiado}
        </p>
      )}
    </div>
  );
}
