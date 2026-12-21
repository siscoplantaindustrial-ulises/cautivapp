import { TEXTOS_COMANDAS as t } from "@/bars/la-cautiva/textos-comandas";
import { insigniaAcento } from "@/components/acceso/estilos";

/** "Lo que más cargás": the products this phone sends most, in two columns within reach; one tap loads them. */
export function Frecuentes<P extends { _id: string; nombre: string }>({
  productos,
  cantidades,
  alElegir,
}: {
  productos: readonly P[];
  /** Units of each product already in the comanda. */
  cantidades: ReadonlyMap<string, number>;
  alElegir: (p: P) => void;
}) {
  if (productos.length === 0) return null;
  return (
    <section aria-label={t.cargar.frecuentes} className="flex flex-col gap-2">
      <h2 className="cartel text-xl">{t.cargar.frecuentes}</h2>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {productos.map((p) => {
          const n = cantidades.get(p._id) ?? 0;
          return (
            <li key={p._id}>
              <button
                type="button"
                onClick={() => alElegir(p)}
                className="papel flex h-full min-h-14 w-full touch-manipulation items-center justify-between gap-2 px-3 py-2 text-left leading-tight font-semibold transition active:scale-[0.97] motion-reduce:active:scale-100"
              >
                <span className="line-clamp-2 min-w-0">{p.nombre}</span>
                {n > 0 && (
                  <span className={`${insigniaAcento} shrink-0`}>
                    <span aria-hidden="true">×{n}</span>
                    <span className="sr-only">{t.cargar.enComanda(n)}</span>
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
