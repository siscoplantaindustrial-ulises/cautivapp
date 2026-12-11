import { TEXTOS_COMANDAS as t } from "@/bars/la-cautiva/textos-comandas";
import { insignia, tarjeta } from "@/components/acceso/estilos";
import { formatearPesos } from "@/lib/carta/dinero";

/** One product of the comanda's loader. `avisoDosPorUno`: the 2x1 hint when a 2x1 applies to it right now (S4), else null. */
export function ProductoCargable({
  producto,
  avisoDosPorUno,
  alElegir,
}: {
  producto: { nombre: string; precio: number; disponible: boolean };
  avisoDosPorUno: string | null;
  alElegir: () => void;
}) {
  return (
    <button type="button" disabled={!producto.disponible} onClick={alElegir} className={`${tarjeta} flex min-h-14 w-full items-center justify-between gap-3 text-left disabled:opacity-50`}>
      <span className="flex flex-col">
        <span className="font-semibold">{producto.nombre}</span>
        {avisoDosPorUno !== null && <span className="text-sm font-semibold text-primary">{avisoDosPorUno}</span>}
      </span>
      <span className="flex items-center gap-2">
        {!producto.disponible && <span className={insignia}>{t.cargar.agotado}</span>}
        <span className="cifras text-sm">{formatearPesos(producto.precio)}</span>
      </span>
    </button>
  );
}
