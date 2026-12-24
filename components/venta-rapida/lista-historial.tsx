import type { textosVentaRapida } from "@/bars/la-cautiva/textos-venta-rapida";
import { botonFila, botonTexto, filaPanel } from "@/components/panel/piezas";
import { formatearPesos } from "@/lib/carta/dinero";
import { fechaCorta, rangoHorario } from "@/lib/venta-rapida/listado";
import { textoItems } from "@/lib/venta-rapida/resumen";

type Textos = typeof textosVentaRapida;

export interface FilaHistorial {
  turnoId: string;
  abiertoEn: number;
  cerradoEn: number;
  total: number;
  cantidadItems: number;
  abiertoPor: { nombre: string } | null;
  cerradoPor: { nombre: string } | null;
}
export type EstadoPaginas = "LoadingFirstPage" | "CanLoadMore" | "LoadingMore" | "Exhausted";

/** S5: ventas cerradas, la más nueva primero: fecha, rango horario, quién cerró, ítems y total. Tocar una abre su detalle. */
export function ListaHistorial({
  filas,
  estado,
  zonaHoraria,
  t,
  onElegir,
  onMas,
}: {
  filas: readonly FilaHistorial[];
  estado: EstadoPaginas;
  zonaHoraria: string;
  t: Pick<Textos, "historial" | "listado" | "items">;
  onElegir: (turnoId: string) => void;
  onMas: () => void;
}) {
  const h = t.historial;
  if (filas.length === 0) {
    return (
      <div className="py-6 text-text-muted">
        <b className="cartel mb-1 block text-xl text-text">{h.vacioTitulo}</b>
        {h.vacioTexto}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <ul aria-label={h.lista} className="flex flex-col">
        {filas.map((f) => {
          const quien = (f.cerradoPor ?? f.abiertoPor)?.nombre;
          return (
            <li key={f.turnoId} className={filaPanel}>
              <button type="button" onClick={() => onElegir(f.turnoId)} className={`${botonFila} grid w-full grid-cols-[1fr_auto] items-center gap-x-3`}>
                <span className="flex min-w-0 flex-col leading-tight [overflow-wrap:anywhere]">
                  <span className="font-semibold">{fechaCorta(f.cerradoEn, zonaHoraria)}</span>
                  <span className="cifras text-sm text-text-muted">
                    {rangoHorario(f.abiertoEn, f.cerradoEn, zonaHoraria, t.listado.rango)}
                    {quien && ` · ${quien}`}
                  </span>
                </span>
                <span className="flex flex-col items-end leading-tight">
                  <span className="cifras font-bold">{formatearPesos(f.total)}</span>
                  <span className="cifras text-sm text-text-muted">{textoItems(f.cantidadItems, t.items)}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {estado === "CanLoadMore" && (
        <button type="button" className={`${botonTexto} self-start`} onClick={onMas}>
          {h.masResultados}
        </button>
      )}
      {estado === "LoadingMore" && (
        <p role="status" className="text-text-muted">
          {h.cargandoMas}
        </p>
      )}
      {estado === "Exhausted" && <p className="text-sm text-text-muted">{h.fin}</p>}
    </div>
  );
}
