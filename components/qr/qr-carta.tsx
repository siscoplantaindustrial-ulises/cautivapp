"use client";

import QRCode from "qrcode";
import { useState, useSyncExternalStore } from "react";
import type { BarCopy } from "@/bars";
import { botonPrincipal, botonSecundario } from "@/components/acceso/estilos";
import { EncabezadoPanel, pantallaPanel } from "@/components/panel/piezas";
import { MARGEN_QR, datosQr } from "@/lib/qr";

const sinSuscripcion = () => () => {};
const origen = () => window.location.origin;
const origenServidor = () => null;

/**
 * S5: QR of the public carta (`<origin>/carta`). The origin comes from the browser (there is no
 * public base URL env var). The QR is always dark on light (theme-independent) so it scans.
 * The screen shows the QR and its actions; `data-imprimible` is the card that only exists on paper.
 */
export function QrCarta({ nombre, textos }: { nombre: string; textos: BarCopy["qr"] }) {
  const base = useSyncExternalStore(sinSuscripcion, origen, origenServidor);
  const [aviso, setAviso] = useState<{ texto: string; error: boolean } | null>(null);
  const url = base ? `${base}/carta` : null;
  const qr = url ? datosQr(url) : null;

  const dibujo = qr ? (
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
  );

  async function copiar(enlace: string) {
    try {
      await navigator.clipboard.writeText(enlace);
      setAviso({ texto: textos.copiado, error: false });
    } catch {
      setAviso({ texto: textos.noCopiado, error: true });
    }
  }

  async function descargar(enlace: string) {
    try {
      const imagen = await QRCode.toDataURL(enlace, { errorCorrectionLevel: "M", margin: MARGEN_QR, width: 1024 });
      const descarga = document.createElement("a");
      descarga.href = imagen;
      descarga.download = "qr-carta.png";
      descarga.click();
      setAviso(null);
    } catch {
      setAviso({ texto: textos.noDescargado, error: true });
    }
  }

  return (
    <div className={pantallaPanel}>
      <EncabezadoPanel titulo={textos.titulo} />
      <div className="flex flex-col gap-6 md:flex-row md:items-center md:gap-8 print:hidden">
        <div className="qr-claro w-full max-w-md flex-none rounded-xl p-2 md:w-1/2">{dibujo}</div>
        <div className="flex min-w-0 flex-col gap-4">
          {url && (
            <div className="flex flex-wrap items-center gap-3">
              <p className="min-w-0 break-all">
                <span className="sr-only">{textos.urlEtiqueta}: </span>
                {url}
              </p>
              <button type="button" className={botonSecundario} onClick={() => void copiar(url)}>
                {textos.copiar}
              </button>
            </div>
          )}
          <div className="flex flex-wrap gap-3">
            <button type="button" className={botonPrincipal} disabled={!url} onClick={() => window.print()}>
              {textos.imprimir}
            </button>
            <button type="button" className={botonSecundario} disabled={!url} onClick={() => url && void descargar(url)}>
              {textos.descargar}
            </button>
          </div>
          {aviso && (
            <p role={aviso.error ? "alert" : "status"} className={`font-semibold ${aviso.error ? "text-danger" : "text-primary"}`}>
              {aviso.texto}
            </p>
          )}
        </div>
      </div>

      <section data-imprimible className="filete hidden w-full max-w-sm flex-col items-center gap-3 p-6 text-center print:flex">
        <span className="cartel text-3xl text-primary">{nombre}</span>
        <p className="cartel text-2xl">{textos.llamado}</p>
        <div className="qr-claro w-full rounded-sm p-2">{dibujo}</div>
        <p className="text-sm text-text-muted">{textos.instruccion}</p>
        {url && (
          <p className="text-sm break-all">
            <span className="sr-only">{textos.urlEtiqueta}: </span>
            {url}
          </p>
        )}
      </section>
    </div>
  );
}
