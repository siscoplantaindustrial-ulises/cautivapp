"use client";

import { useState, useSyncExternalStore } from "react";
import type { BarCopy } from "@/bars";
import { botonSecundario } from "@/components/acceso/estilos";
import { rutaReserva, textoEnlace, urlReserva } from "@/lib/reservas/reservar";

type Textos = BarCopy["reservas"]["detalle"];

const sinSuscripcion = () => () => {};
const origenActual = () => window.location.origin;
const origenServidor = () => "";

/**
 * S4/S14: el enlace es la única forma de volver a la reserva, así que se muestra como un enlace de verdad
 * (tocarlo abre la reserva) con el porqué al lado; copiar y compartir son secundarios.
 * `compacto`: la versión chica que queda en la página de la reserva (p. ej. al llegar desde el recordatorio).
 */
export function EnlaceReserva({ token, t, compacto = false }: { token: string; t: Textos; compacto?: boolean }) {
  const [estado, setEstado] = useState<"ok" | "error" | null>(null);
  const origen = useSyncExternalStore(sinSuscripcion, origenActual, origenServidor);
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

  const botonChico = `${botonSecundario} min-h-12`;

  return (
    <section aria-labelledby="enlace-reserva-titulo" className={`kraft flex flex-col ${compacto ? "gap-2 px-4 py-3" : "gap-3 px-5 py-4"}`}>
      <p id="enlace-reserva-titulo" className={compacto ? "font-semibold" : "cartel text-2xl"}>
        {compacto ? t.enlaceCompactoTitulo : t.guardaEnlace}
      </p>
      <p className={compacto ? "text-sm" : undefined}>
        {compacto ? `${t.guardaEnlace}: ${t.enlaceParaQue[0].toLowerCase()}${t.enlaceParaQue.slice(1)}` : t.enlaceParaQue}{" "}
        <span className="font-semibold">{t.enlaceSinEnlace}</span>
      </p>
      {!compacto && <p className="rotulo">{t.enlaceAbrir}</p>}
      <a
        href={rutaReserva(token)}
        className={`cifras flex min-h-14 items-center rounded-xl bg-surface px-4 py-3 font-semibold break-all text-primary underline underline-offset-4 ${compacto ? "text-sm" : "text-base"}`}
      >
        {textoEnlace(origen, token)}
      </a>
      <div className="flex flex-col gap-2 sm:flex-row">
        <button type="button" className={botonChico} onClick={copiar}>
          {t.copiar}
        </button>
        {puedeCompartir && (
          <button type="button" className={botonChico} onClick={compartir}>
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
    </section>
  );
}
