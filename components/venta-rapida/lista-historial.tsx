import type { textosVentaRapida } from "@/bars/la-cautiva/textos-venta-rapida";
import { botonSecundario } from "@/components/acceso/estilos";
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
}
export type EstadoPaginas = "LoadingFirstPage" | "CanLoadMore" | "LoadingMore" | "Exhausted";

/** S5: ventas cerradas, la más nueva primero: fecha, rango horario, ítems y total. Tocar una abre su detalle. */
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
      <div className="rounded-xl border border-dashed border-ornament p-6 text-center text-text-muted">
        <b className="cartel mb-1 block text-xl text-text">{h.vacioTitulo}</b>
        {h.vacioTexto}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <ul aria-label={h.lista} className="papel flex flex-col px-2">
        {filas.map((f) => (
          <li key={f.turnoId} className="border-b border-rule last:border-b-0">
            <button
              type="button"
              onClick={() => onElegir(f.turnoId)}
              className="grid min-h-14 w-full grid-cols-[1fr_auto] items-center gap-x-3 rounded-lg px-2 py-2.5 text-left transition-colors hover:bg-surface motion-reduce:transition-none"
            >
              <span className="flex flex-col leading-tight">
                <span className="font-semibold">{fechaCorta(f.cerradoEn, zonaHoraria)}</span>
                <span className="text-sm text-text-muted tabular-nums">{rangoHorario(f.abiertoEn, f.cerradoEn, zonaHoraria, t.listado.rango)}</span>
              </span>
              <span className="flex flex-col items-end leading-tight">
                <span className="font-extrabold tabular-nums">{formatearPesos(f.total)}</span>
                <span className="text-sm text-text-muted tabular-nums">{textoItems(f.cantidadItems, t.items)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {estado === "CanLoadMore" && (
        <div>
          <button type="button" className={botonSecundario} onClick={onMas}>
            {h.masResultados}
          </button>
        </div>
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
