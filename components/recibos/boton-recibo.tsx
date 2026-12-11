"use client";

import { useState } from "react";
import { botonSecundario } from "@/components/acceso/estilos";
import { rellenar } from "@/lib/acceso/personal";
import type { ConfigRecibo, DatosRecibo } from "@/lib/recibos/pdf";

/** Builds the PDF in the browser and hands it to the download. */
async function descargar(recibo: DatosRecibo, config: ConfigRecibo) {
  const { construirPdf, formatearNumero } = await import("@/lib/recibos/pdf");
  const bytes = await construirPdf(recibo, config);
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `recibo-${formatearNumero(recibo.numero)}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** S3 S11 S12: one receipt, "Descargar recibo"; a failure shows the error and lets the user retry. */
export function BotonRecibo({ recibo, config, etiqueta }: { recibo: DatosRecibo; config: ConfigRecibo; etiqueta?: string }) {
  const ui = config.textos.ui;
  const [estado, setEstado] = useState<"quieto" | "generando" | "error">("quieto");

  async function generar() {
    setEstado("generando");
    try {
      await descargar(recibo, config);
      setEstado("quieto");
    } catch {
      setEstado("error");
    }
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <button type="button" disabled={estado === "generando"} onClick={() => void generar()} className={`${botonSecundario} min-h-11`}>
        {estado === "generando" ? ui.descargando : estado === "error" ? ui.reintentar : (etiqueta ?? ui.descargar)}
      </button>
      {estado === "error" && (
        <p role="alert" className="rounded-xl bg-danger px-3 py-2 font-semibold text-bg">
          {ui.error}
        </p>
      )}
    </div>
  );
}

/** "Recibo N° 000123" / "Devolución · recibo N° 000124". */
export function rotuloRecibo(recibo: DatosRecibo, config: ConfigRecibo): string {
  const ui = config.textos.ui;
  return rellenar(recibo.tipo === "devolucion" ? ui.devolucion : recibo.tipo === "cuenta" ? ui.cuenta : ui.recibo, { numero: String(recibo.numero).padStart(6, "0") });
}
