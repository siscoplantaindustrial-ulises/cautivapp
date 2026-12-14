"use client";

import { useState } from "react";
import { textosVentaRapida as t } from "@/bars/la-cautiva/textos-venta-rapida";
import { construirCsv } from "@/lib/venta-rapida/csv";
import { descargar } from "@/lib/venta-rapida/descargar";
import { nombreArchivo, type DatosListado } from "@/lib/venta-rapida/listado";
import { AccionesListado } from "./acciones-listado";

/** S8: las acciones de un listado cerrado, con su comportamiento real (imprimir, CSV y PDF en el navegador). */
export function BarraExportar({
  datos,
  zonaHoraria,
  nombreBar,
  etiquetaVolver,
  onVolver,
}: {
  datos: DatosListado & { cerradoEn: number };
  zonaHoraria: string;
  nombreBar: string;
  etiquetaVolver: string;
  onVolver: () => void;
}) {
  const [generando, setGenerando] = useState(false);
  const [error, setError] = useState(false);

  async function pdf() {
    setGenerando(true);
    setError(false);
    try {
      const { construirPdf } = await import("@/lib/venta-rapida/pdf");
      const bytes = await construirPdf(datos, { nombreBar, zonaHoraria, textos: t.listado });
      descargar(new Blob([bytes as BlobPart], { type: "application/pdf" }), nombreArchivo(datos.cerradoEn, zonaHoraria, "pdf"));
    } catch {
      setError(true);
    } finally {
      setGenerando(false);
    }
  }

  return (
    <AccionesListado
      t={t}
      generando={generando}
      error={error}
      etiquetaVolver={etiquetaVolver}
      onImprimir={() => window.print()}
      onCsv={() =>
        descargar(
          new Blob([construirCsv(datos, t.listado)], { type: "text/csv;charset=utf-8" }),
          nombreArchivo(datos.cerradoEn, zonaHoraria, "csv"),
        )
      }
      onPdf={() => void pdf()}
      onVolver={onVolver}
    />
  );
}
