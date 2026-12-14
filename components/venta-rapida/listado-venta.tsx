import type { textosVentaRapida } from "@/bars/la-cautiva/textos-venta-rapida";
import { formatearPesos } from "@/lib/carta/dinero";
import { formatearHora } from "@/lib/listos/hora";
import { fechaCorta, rangoHorario, type DatosListado } from "@/lib/venta-rapida/listado";
import { textoItems } from "@/lib/venta-rapida/resumen";

type Textos = typeof textosVentaRapida;

/**
 * S4 S5 S8: el listado de lo vendido (cierre, vista previa e historial). `data-imprimible` lo deja como lo único que sale
 * al imprimir (regla de impresión de globals.css). Sin `cerradoEn` es la vista previa: no muestra horario de cierre.
 */
export function ListadoVenta({
  datos,
  zonaHoraria,
  t,
  titulo,
  compacto = false,
}: {
  datos: DatosListado;
  zonaHoraria: string;
  t: Pick<Textos, "listado" | "items">;
  titulo: string;
  /** Dentro del diálogo: sin tarjeta propia. */
  compacto?: boolean;
}) {
  const l = t.listado;
  const horario =
    datos.cerradoEn === null
      ? `${formatearHora(datos.abiertoEn, zonaHoraria)} h`
      : rangoHorario(datos.abiertoEn, datos.cerradoEn, zonaHoraria, l.rango);
  const quien = [datos.abiertoPor && `${l.abrio}: ${datos.abiertoPor.nombre}`, datos.cerradoPor && `${l.cerro}: ${datos.cerradoPor.nombre}`].filter(Boolean);
  return (
    <article data-imprimible aria-labelledby="listado-titulo" className={`${compacto ? "" : "papel p-5 sm:p-6"} flex min-w-0 flex-col gap-3`}>
      <div>
        <p className="rotulo">{l.rotulo}</p>
        <h2 id="listado-titulo" tabIndex={-1} className="cartel text-3xl outline-none">
          {titulo}
        </h2>
      </div>
      <dl className="flex flex-wrap gap-x-6 gap-y-1 text-text-muted">
        <div className="flex gap-1.5">
          <dt>{l.fecha}:</dt>
          <dd className="font-semibold text-text">{fechaCorta(datos.cerradoEn ?? datos.abiertoEn, zonaHoraria)}</dd>
        </div>
        <div className="flex gap-1.5">
          <dt>{datos.cerradoEn === null ? `${l.apertura}:` : `${l.apertura} – ${l.cierre}:`}</dt>
          <dd className="font-semibold text-text tabular-nums">{horario}</dd>
        </div>
        {quien.length > 0 && <div className="font-semibold text-text">{quien.join(" · ")}</div>}
      </dl>
      {datos.lineas.length === 0 ? (
        <p className="rounded-xl border border-dashed border-ornament p-5 text-center text-text-muted">{l.sinVentas}</p>
      ) : (
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b-2 border-rule text-sm text-text-muted">
              <th scope="col" className="py-2 pr-3 font-semibold">{l.columnas.producto}</th>
              <th scope="col" className="px-2 py-2 text-right font-semibold">{l.columnas.cantidad}</th>
              <th scope="col" className="px-2 py-2 text-right font-semibold">{l.columnas.precioUnitario}</th>
              <th scope="col" className="py-2 pl-2 text-right font-semibold">{l.columnas.subtotal}</th>
            </tr>
          </thead>
          <tbody>
            {datos.lineas.map((x, i) => (
              <tr key={`${x.nombre}-${i}`} className="border-b border-rule">
                <th scope="row" className="py-2 pr-3 font-semibold">{x.nombre}</th>
                <td className="px-2 py-2 text-right tabular-nums">{x.cantidad}</td>
                <td className="px-2 py-2 text-right tabular-nums">{formatearPesos(x.precioUnitario)}</td>
                <td className="py-2 pl-2 text-right font-extrabold tabular-nums">{formatearPesos(x.subtotal)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}
      <div className="flex items-baseline justify-between gap-3 border-t-2 border-accent/40 pt-3">
        <div>
          <span className="rotulo block">{l.totalVendido}</span>
          <b className="tabular-nums">{textoItems(datos.cantidadItems, t.items)}</b>
        </div>
        <span className="cartel text-4xl tabular-nums">{formatearPesos(datos.total)}</span>
      </div>
    </article>
  );
}
