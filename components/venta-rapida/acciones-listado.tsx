import type { textosVentaRapida } from "@/bars/la-cautiva/textos-venta-rapida";
import { botonPrincipal } from "@/components/acceso/estilos";
import { botonTexto } from "@/components/panel/piezas";

/** S8: la vuelta a la izquierda y Descargar CSV / Descargar PDF / Imprimir juntos. No se imprime (print:hidden). */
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
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button type="button" className={`${botonTexto} mr-auto`} onClick={onVolver}>
          <span aria-hidden="true">←</span>
          {etiquetaVolver}
        </button>
        <button type="button" className={botonTexto} onClick={onCsv}>
          {e.csv}
        </button>
        <button type="button" className={botonTexto} disabled={generando} onClick={onPdf}>
          {generando ? e.generando : e.pdf}
        </button>
        <button type="button" className={botonPrincipal} onClick={onImprimir}>
          {e.imprimir}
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
