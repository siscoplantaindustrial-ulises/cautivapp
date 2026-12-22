"use client";

import { useSyncExternalStore } from "react";
import { textosSalon } from "@/bars/la-cautiva/textos-salon";
import { datosQr } from "@/lib/qr";
import { urlDeMesa } from "@/lib/salon-panel/salon";
import { botonPrincipal } from "@/components/acceso/estilos";

const sinSuscripcion = () => () => {};
const origen = () => window.location.origin;
const origenServidor = () => null;

export interface MesaQr {
  _id: string;
  numero: number;
  sector: string | null;
  qrId: string;
}

/** S1 + S7: one printable card per active table; the QR carries `<origin>/m/<qrId>`. */
export function HojaQr({ mesas }: { mesas: MesaQr[] }) {
  const base = useSyncExternalStore(sinSuscripcion, origen, origenServidor);
  const t = textosSalon.qr;
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-col items-start gap-3 print:hidden">
        <h2 className="cartel text-2xl">{t.titulo}</h2>
        <p className="max-w-prose text-text-muted">{t.intro}</p>
        <button type="button" className={botonPrincipal} disabled={!base || mesas.length === 0} onClick={() => window.print()}>
          {t.imprimir}
        </button>
      </div>
      {mesas.length === 0 ? (
        <p className="text-text-muted print:hidden">{t.sinMesas}</p>
      ) : (
        <ul data-imprimible className="grid w-full grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-6 print:grid-cols-2 print:gap-3">
          {mesas.map((m) => {
            const qr = base ? datosQr(urlDeMesa(base, m.qrId)) : null;
            return (
              <li key={m._id} className="filete flex break-inside-avoid flex-col items-center gap-2 p-4 text-center">
                <span className="cartel text-5xl leading-none">
                  {textosSalon.mesas.mesa} {m.numero}
                </span>
                <span className="text-sm text-text-muted">{m.sector ?? "\u00a0"}</span>
                <div className="qr-claro w-full max-w-48 rounded-sm p-1">
                  {qr ? (
                    <svg role="img" aria-label={`${t.alt} ${m.numero}`} viewBox={`0 0 ${qr.lado} ${qr.lado}`} shapeRendering="crispEdges" className="block h-auto w-full">
                      <path d={qr.ruta} fill="currentColor" />
                    </svg>
                  ) : (
                    <p className="flex aspect-square items-center justify-center text-sm">{t.cargando}</p>
                  )}
                </div>
                <span className="text-xs">{t.instruccion}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
