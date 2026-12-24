import type { FormEvent } from "react";
import type { textosVentaRapida } from "@/bars/la-cautiva/textos-venta-rapida";
import { botonPeligro, botonPrincipal, botonSecundario, campo, etiqueta } from "@/components/acceso/estilos";
import { botonFila, botonTextoPeligro, Estado, filaPanel, PanelLateral, PiePanel, Ventana } from "@/components/panel/piezas";
import { centavosATexto, formatearPesos } from "@/lib/carta/dinero";
import { rellenar } from "@/lib/venta-rapida/resumen";

type Textos = Pick<typeof textosVentaRapida, "gestionAtajos">;

export interface AtajoGestion {
  _id: string;
  nombre: string;
  precio: number;
  activo: boolean;
}

function Mensajes({ error, aviso }: { error: string | null; aviso?: string }) {
  return (
    <>
      {error && (
        <p role="alert" className="font-semibold text-danger">
          {error}
        </p>
      )}
      <p role="status" className="font-semibold text-success empty:sr-only">
        {aviso}
      </p>
    </>
  );
}

/**
 * S12: lista de atajos; tocar uno abre el panel lateral para editarlo, desactivarlo o eliminarlo. Sin estado propio:
 * lo abierto, los errores y el parseo de pesos los maneja `PantallaAtajos`. Con o sin venta abierta.
 */
export function GestionAtajos({
  atajos,
  abierto,
  confirmandoEliminarId,
  error,
  aviso,
  pendiente,
  t,
  onAbrir,
  onCrear,
  onGuardar,
  onEditar,
  onConfirmarEliminar,
  onEliminar,
}: {
  atajos: readonly AtajoGestion[];
  /** Id del atajo abierto en el panel lateral, "nuevo" o nada. */
  abierto: string | null;
  confirmandoEliminarId: string | null;
  error: string | null;
  /** Resultado de una acción que deja el panel abierto. */
  aviso: string;
  pendiente: boolean;
  t: Textos;
  onAbrir: (id: string | null) => void;
  onCrear: (nombre: string, precio: string) => void;
  onGuardar: (id: string, nombre: string, precio: string) => void;
  onEditar: (id: string, cambios: { activo: boolean }) => void;
  onConfirmarEliminar: (id: string | null) => void;
  onEliminar: (id: string) => void;
}) {
  const g = t.gestionAtajos;
  const enEdicion = atajos.find((a) => a._id === abierto);
  const aEliminar = atajos.find((a) => a._id === confirmandoEliminarId);

  const enviar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const datos = new FormData(e.currentTarget);
    const nombre = String(datos.get("nombre") ?? "");
    const precio = String(datos.get("precio") ?? "");
    if (enEdicion) onGuardar(enEdicion._id, nombre, precio);
    else onCrear(nombre, precio);
  };

  return (
    <>
      {atajos.length === 0 ? (
        <div className="py-8 text-text-muted">
          <p className="font-semibold text-text">{g.vacioTitulo}</p>
          <p>{g.vacioTexto}</p>
        </div>
      ) : (
        <ul aria-label={g.lista} className="flex flex-col border-t border-rule">
          {atajos.map((a) => (
            <li key={a._id} className={`${filaPanel} grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 sm:grid-cols-[minmax(0,1fr)_8rem_9rem]`}>
              <button type="button" className={`${botonFila} min-h-11`} aria-label={rellenar(g.editarAtajo, { nombre: a.nombre })} onClick={() => onAbrir(a._id)}>
                <span className={`block font-semibold [overflow-wrap:anywhere] ${a.activo ? "" : "text-text-muted"}`}>{a.nombre}</span>
              </button>
              <p className="cifras text-right font-bold">{formatearPesos(a.precio)}</p>
              <p className="col-span-2 sm:col-span-1 sm:justify-self-end">
                <Estado tono={a.activo ? "bien" : "apagado"}>{a.activo ? g.activo : g.inactivo}</Estado>
              </p>
            </li>
          ))}
        </ul>
      )}

      {(enEdicion || abierto === "nuevo") && (
        <PanelLateral titulo={enEdicion?.nombre ?? g.nuevo} cerrar={g.cerrar} alCerrar={() => onAbrir(null)}>
          <form key={enEdicion?._id ?? "nuevo"} onSubmit={enviar} className="flex flex-1 flex-col">
            <div className="flex flex-col gap-5 p-5">
              {!enEdicion && <p className="text-sm text-text-muted">{g.intro}</p>}
              <label className={etiqueta}>
                {g.nombre}
                <input name="nombre" type="text" required maxLength={100} defaultValue={enEdicion?.nombre} placeholder={g.nombreEjemplo} className={campo} />
              </label>
              <label className={etiqueta}>
                {g.precio}
                <input
                  name="precio"
                  type="text"
                  inputMode="decimal"
                  required
                  defaultValue={enEdicion && centavosATexto(enEdicion.precio)}
                  placeholder={g.precioEjemplo}
                  className={`${campo} cifras`}
                />
              </label>
              {enEdicion && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-rule pt-4">
                  <button type="button" className={botonSecundario} disabled={pendiente} onClick={() => onEditar(enEdicion._id, { activo: !enEdicion.activo })}>
                    {enEdicion.activo ? g.desactivar : g.activar}
                  </button>
                  <button type="button" className={botonTextoPeligro} disabled={pendiente} onClick={() => onConfirmarEliminar(enEdicion._id)}>
                    {g.eliminar}
                  </button>
                </div>
              )}
            </div>
            <PiePanel avisos={<Mensajes error={aEliminar ? null : error} aviso={aviso} />}>
              <button type="button" className={botonSecundario} onClick={() => onAbrir(null)}>
                {g.cancelar}
              </button>
              <button type="submit" className={botonPrincipal} disabled={pendiente}>
                {enEdicion ? g.guardar : g.crear}
              </button>
            </PiePanel>
          </form>
        </PanelLateral>
      )}

      {aEliminar && (
        <Ventana titulo={rellenar(g.eliminarAtajo, { nombre: aEliminar.nombre })} alCerrar={() => onConfirmarEliminar(null)}>
          <p>{rellenar(g.confirmarEliminar, { nombre: aEliminar.nombre })}</p>
          <Mensajes error={error} />
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className={botonSecundario} onClick={() => onConfirmarEliminar(null)}>
              {g.volver}
            </button>
            <button type="button" className={botonPeligro} disabled={pendiente} onClick={() => onEliminar(aEliminar._id)}>
              {g.siEliminar}
            </button>
          </div>
        </Ventana>
      )}
    </>
  );
}
