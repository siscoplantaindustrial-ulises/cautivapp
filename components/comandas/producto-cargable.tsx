import { TEXTOS_COMANDAS as t } from "@/bars/la-cautiva/textos-comandas";
import { insignia, insigniaAcento, tarjeta } from "@/components/acceso/estilos";
import { formatearPesos } from "@/lib/carta/dinero";

/** One product of the comanda's loader. `avisoDosPorUno`: the 2x1 hint when a 2x1 applies to it right now (S4), else null. */
export function ProductoCargable({
  producto,
  avisoDosPorUno,
  cantidad = 0,
  agotando = false,
  ocupado = false,
  alElegir,
}: {
  producto: { nombre: string; precio: number; disponible: boolean };
  avisoDosPorUno: string | null;
  /** Units already in the comanda: shown on the card. */
  cantidad?: number;
  /** "Se terminó" mode: the tap switches its availability, so a sold-out one can be tapped too. */
  agotando?: boolean;
  ocupado?: boolean;
  alElegir: () => void;
}) {
  return (
    <button type="button" disabled={agotando ? ocupado : !producto.disponible} onClick={alElegir} className={`${tarjeta} flex min-h-14 w-full items-center justify-between gap-3 text-left transition disabled:opacity-50 lg:h-full lg:min-h-28 lg:flex-col lg:items-stretch lg:p-4 lg:enabled:hover:-translate-y-0.5 lg:enabled:hover:brightness-105 lg:enabled:active:scale-[0.98]`}>
      <span className="flex flex-col">
        <span className="font-semibold">{producto.nombre}</span>
        {avisoDosPorUno !== null && <span className="text-sm font-semibold text-primary">{avisoDosPorUno}</span>}
      </span>
      <span className="flex items-center gap-2 lg:flex-row-reverse lg:justify-between">
        {agotando && <span className={`text-sm font-semibold ${producto.disponible ? "text-danger" : "text-success"}`}>{producto.disponible ? t.seTermino.marcar : t.seTermino.volver}</span>}
        {!agotando && cantidad > 0 && (
          <span className={insigniaAcento}>
            <span aria-hidden="true">×{cantidad}</span>
            <span className="sr-only">{t.cargar.enComanda(cantidad)}</span>
          </span>
        )}
        {!producto.disponible && <span className={insignia}>{t.cargar.agotado}</span>}
        <span className="cifras text-sm lg:mr-auto lg:text-base">{formatearPesos(producto.precio)}</span>
      </span>
    </button>
  );
}
