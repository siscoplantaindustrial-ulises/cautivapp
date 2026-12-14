import type { textosVentaRapida } from "@/bars/la-cautiva/textos-venta-rapida";
import { botonPrincipal, botonSecundario } from "@/components/acceso/estilos";

/** S8: Imprimir / Descargar CSV / Descargar PDF y la vuelta. No se imprime (print:hidden). */
export function AccionesListado({
  t,
  generando,
  error,
  etiquetaVolver,
  onImprimir,
  onCsv,
  onPdf,
  onVolver,
}: {
  t: Pick<typeof textosVentaRapida, "exportar">;
  generando: boolean;
  error: boolean;
  etiquetaVolver: string;
  onImprimir: () => void;
  onCsv: () => void;
  onPdf: () => void;
  onVolver: () => void;
}) {
  const e = t.exportar;
  return (
    <div role="group" aria-label={e.etiqueta} className="flex flex-col gap-2 print:hidden">
      <div className="flex flex-wrap gap-2">
        <button type="button" className={botonPrincipal} onClick={onImprimir}>
          {e.imprimir}
        </button>
        <button type="button" className={botonSecundario} onClick={onCsv}>
          {e.csv}
        </button>
        <button type="button" className={botonSecundario} disabled={generando} onClick={onPdf}>
          {generando ? e.generando : e.pdf}
        </button>
        <button type="button" className={botonSecundario} onClick={onVolver}>
          {etiquetaVolver}
        </button>
      </div>
      {error && (
        <p role="alert" className="font-semibold text-danger">
          {e.error}
        </p>
      )}
    </div>
  );
}
