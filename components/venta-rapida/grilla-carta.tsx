import type { textosVentaRapida } from "@/bars/la-cautiva/textos-venta-rapida";
import { formatearPesos } from "@/lib/carta/dinero";
import { esCategoriaConFoto, FILTRO_ATAJOS, productosVisibles, rellenar, tarjetasAtajos, type CategoriaCarta, type TarjetaProducto } from "@/lib/venta-rapida/resumen";

type Textos = typeof textosVentaRapida;
type Agregar = (producto: { _id: string; nombre: string; precio: number; atajo?: true }) => void;

/** Un borde de color por categoría (artboard 03): solo colores semánticos. */
const TONOS = ["border-l-ornament", "border-l-info", "border-l-accent", "border-l-primary"] as const;

const chip =
  "inline-flex min-h-11 items-center rounded-full border border-rule px-4 font-semibold text-text-muted transition hover:border-ornament aria-pressed:border-on-seleccion aria-pressed:bg-seleccion aria-pressed:text-on-seleccion";

/** S1 S2: filtro por categoría y tarjetas de texto; tocar una tarjeta suma una unidad. */
export function GrillaCarta({
  carta,
  atajos = [],
  cantidades,
  categoriaId,
  onCategoria,
  onAgregar,
  t,
}: {
  carta: readonly CategoriaCarta[];
  /** Atajos activos (T7): primer grupo de la grilla. */
  atajos?: readonly { _id: string; nombre: string; precio: number }[];
  cantidades: Readonly<Record<string, number>>;
  categoriaId: string | null;
  onCategoria: (categoryId: string | null) => void;
  onAgregar: Agregar;
  t: Pick<Textos, "filtros" | "grilla" | "atajos">;
}) {
  const visibles = productosVisibles(carta, categoriaId);
  const deAtajos = categoriaId === null || categoriaId === FILTRO_ATAJOS ? tarjetasAtajos(atajos, t.atajos.grupo) : [];
  return (
    <section className="flex min-w-0 flex-col gap-4" aria-label={t.grilla.etiqueta}>
      <div role="group" aria-label={t.filtros.etiqueta} className="flex flex-wrap gap-2">
        <button type="button" className={chip} aria-pressed={categoriaId === null} onClick={() => onCategoria(null)}>
          {t.filtros.todo}
        </button>
        {atajos.length > 0 && (
          <button type="button" className={chip} aria-pressed={categoriaId === FILTRO_ATAJOS} onClick={() => onCategoria(FILTRO_ATAJOS)}>
            {t.atajos.grupo}
          </button>
        )}
        {carta.map((c) => (
          <button
            key={c.categoryId}
            type="button"
            className={chip}
            aria-pressed={categoriaId === c.categoryId}
            onClick={() => onCategoria(c.categoryId)}
          >
            {c.nombre}
          </button>
        ))}
      </div>
      {deAtajos.length > 0 && (
        <div className="flex flex-col gap-2">
          <h2 className="rotulo">{t.atajos.grupo}</h2>
          <ul aria-label={t.atajos.grupo} className="grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-3">
            {deAtajos.map((p) => (
              <Tarjeta key={p._id} p={p} cantidad={cantidades[p._id] ?? 0} onAgregar={onAgregar} t={t} />
            ))}
          </ul>
        </div>
      )}
      {visibles.length === 0 ? (
        deAtajos.length === 0 && <p className="text-text-muted">{t.grilla.sinProductos}</p>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-3">
          {visibles.map((p) => (
            <Tarjeta key={p._id} p={p} cantidad={cantidades[p._id] ?? 0} onAgregar={onAgregar} t={t} />
          ))}
        </ul>
      )}
    </section>
  );
}

function Tarjeta({
  p,
  cantidad,
  onAgregar,
  t,
}: {
  p: TarjetaProducto;
  cantidad: number;
  onAgregar: Agregar;
  t: Pick<Textos, "grilla">;
}) {
  const vertical = !p.atajo && esCategoriaConFoto(p.categoria);
  return (
    <li
      className={`relative rounded-xl border border-rule bg-surface shadow-sm ${vertical ? "overflow-hidden" : `border-l-[6px] ${TONOS[p.tono % TONOS.length]}`} ${
        cantidad > 0 ? "ring-2 ring-accion shadow-md" : ""
      } ${p.disponible ? "" : "border-dashed"}`}
    >
      <button
        type="button"
        onClick={() => onAgregar({ _id: p._id, nombre: p.nombre, precio: p.precio, ...(p.atajo ? { atajo: true as const } : {}) })}
        className={`flex w-full touch-manipulation flex-col text-left transition-transform active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 ${
          vertical ? "h-full" : "min-h-28 gap-0.5 rounded-xl p-3"
        }`}
      >
        {vertical ? (
          <>
            {/* Recuadro cuadrado fijo: la foto se ajusta adentro (absoluta) para que su tamaño original no cambie el de la tarjeta. */}
            <span className="block p-3 pb-0">
              <span className={`relative block aspect-square w-full overflow-hidden ${p.fotoUrl ? "bg-white" : "bg-on-seleccion/10"}`}>
                {p.fotoUrl && (
                  // eslint-disable-next-line @next/next/no-img-element -- URL firmada de Convex Storage, sin dominio fijo para next/image
                  <img src={p.fotoUrl} alt="" className="absolute inset-0 size-full object-contain" loading="lazy" />
                )}
              </span>
            </span>
            <span className="flex flex-1 flex-col gap-1 p-3">
              <span className="line-clamp-2 min-h-[2.3em] leading-tight font-semibold">{p.nombre}</span>
              <span className="mt-auto text-lg font-extrabold tabular-nums">{formatearPesos(p.precio)}</span>
            </span>
          </>
        ) : (
          <>
            <span className="rotulo">{p.categoria}</span>
            <span className="line-clamp-3 flex-1 leading-tight font-semibold">{p.nombre}</span>
            <span className="text-lg font-extrabold tabular-nums">{formatearPesos(p.precio)}</span>
          </>
        )}
        {!p.disponible && (
          <span className="text-sm font-semibold text-danger">
            {t.grilla.agotado}
            <span className="sr-only">. {t.grilla.agotadoAviso}</span>
          </span>
        )}
        {cantidad > 0 && <span className="sr-only">, {rellenar(t.grilla.enTicket, { n: cantidad })}</span>}
      </button>
      {cantidad > 0 && (
        <span
          aria-hidden="true"
          className="absolute top-2 right-2 grid h-[30px] min-w-[30px] place-items-center rounded-full bg-accent px-2 font-extrabold text-on-accent tabular-nums"
        >
          {cantidad}
        </span>
      )}
    </li>
  );
}
