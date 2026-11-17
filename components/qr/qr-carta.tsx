"use client";

import { useSyncExternalStore } from "react";
import type { BarCopy } from "@/bars";
import { datosQr } from "@/lib/qr";

const sinSuscripcion = () => () => {};
const origen = () => window.location.origin;
const origenServidor = () => null;

/**
 * S5: printable QR of the public carta (`<origin>/carta`). The origin comes from the
 * browser (there is no public base URL env var). The QR is always dark on a light card
 * (theme-independent) so it scans in day and night themes; `data-imprimible` is what
 * the print stylesheet keeps.
 */
export function QrCarta({ nombre, textos }: { nombre: string; textos: BarCopy["qr"] }) {
  const base = useSyncExternalStore(sinSuscripcion, origen, origenServidor);
  const url = base ? `${base}/carta` : null;
  const qr = url ? datosQr(url) : null;

  return (
    <div className="flex flex-col items-start gap-4">
      <p className="max-w-prose text-text-muted print:hidden">{textos.intro}</p>
      <section
        data-imprimible
        className="filete flex w-full max-w-sm flex-col items-center gap-3 p-6 text-center"
      >
        <span className="cartel text-3xl text-primary">{nombre}</span>
        <p className="cartel text-2xl">{textos.llamado}</p>
        <div className="qr-claro w-full rounded-sm p-2">
          {qr ? (
            <svg
              role="img"
              aria-label={textos.qrAlt}
              viewBox={`0 0 ${qr.lado} ${qr.lado}`}
              shapeRendering="crispEdges"
              className="block h-auto w-full"
            >
              <path d={qr.ruta} fill="currentColor" />
            </svg>
          ) : (
            <p className="flex aspect-square items-center justify-center text-sm">{textos.cargando}</p>
          )}
        </div>
        <p className="text-sm text-text-muted">{textos.instruccion}</p>
        {url && (
          <p className="text-sm break-all">
            <span className="sr-only">{textos.urlEtiqueta}: </span>
            {url}
          </p>
        )}
      </section>
      <button
        type="button"
        onClick={() => window.print()}
        disabled={!url}
        className="rounded-sm bg-primary px-4 py-2 font-semibold text-on-primary disabled:opacity-50 print:hidden"
      >
        {textos.imprimir}
      </button>
    </div>
  );
}
