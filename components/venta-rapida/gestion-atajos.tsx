import type { FormEvent } from "react";
import type { textosVentaRapida } from "@/bars/la-cautiva/textos-venta-rapida";
import { botonPeligro, botonPrincipal, botonSecundario, campo, etiqueta } from "@/components/acceso/estilos";
import { centavosATexto, formatearPesos } from "@/lib/carta/dinero";
import { rellenar } from "@/lib/venta-rapida/resumen";

type Textos = Pick<typeof textosVentaRapida, "gestionAtajos">;

export interface AtajoGestion {
  _id: string;
  nombre: string;
  precio: number;
  activo: boolean;
}

/** Lee el formulario sin estado propio; `alEnviar` devuelve true si se guardó. Al guardar un alta, el formulario se vacía. */
function enviar(alEnviar: (nombre: string, precio: string) => Promise<boolean> | boolean, vaciar: boolean) {
  return async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const datos = new FormData(form);
    const ok = await alEnviar(String(datos.get("nombre") ?? ""), String(datos.get("precio") ?? ""));
    if (ok && vaciar) form.reset();
  };
}

function Formulario({
  t,
  inicial,
  etiquetaEnviar,
  pendiente,
  onEnviar,
  onCancelar,
  vaciar,
}: {
  t: Textos["gestionAtajos"];
  inicial?: AtajoGestion;
  etiquetaEnviar: string;
  pendiente: boolean;
  onEnviar: (nombre: string, precio: string) => Promise<boolean> | boolean;
  onCancelar?: () => void;
  vaciar: boolean;
}) {
  return (
    <form onSubmit={enviar(onEnviar, vaciar)} className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto] sm:items-end">
      <label className={etiqueta}>
        {t.nombre}
        <input name="nombre" type="text" required maxLength={100} defaultValue={inicial?.nombre} placeholder={t.nombreEjemplo} className={campo} />
      </label>
      <label className={etiqueta}>
        {t.precio}
        <input
          name="precio"
          type="text"
          inputMode="decimal"
          required
          defaultValue={inicial === undefined ? undefined : centavosATexto(inicial.precio)}
          placeholder={t.precioEjemplo}
          className={campo}
        />
      </label>
      <div className="flex gap-2">
        <button type="submit" className={botonPrincipal} disabled={pendiente}>
          {etiquetaEnviar}
        </button>
        {onCancelar && (
          <button type="button" className={botonSecundario} onClick={onCancelar}>
            {t.cancelar}
          </button>
        )}
      </div>
    </form>
  );
}

const accionFila =
  "inline-flex min-h-11 items-center rounded-xl border border-rule bg-surface px-4 font-semibold transition-colors hover:border-ornament motion-reduce:transition-none";

/**
 * S12: alta, edición y activar/desactivar de los atajos de venta rápida. Sin estado propio: `editandoId`, el error y
 * el parseo de pesos los maneja `PantallaAtajos`. Con o sin venta abierta.
 */
export function GestionAtajos({
  atajos,
  editandoId,
  error,
  pendiente,
  t,
  onCrear,
  onGuardar,
  onEditar,
  onEditandoId,
  confirmandoEliminarId,
  onConfirmarEliminar,
  onEliminar,
}: {
  atajos: readonly AtajoGestion[];
  editandoId?: string | null;
  error: string | null;
  pendiente: boolean;
  t: Textos;
  onCrear: (nombre: string, precio: string) => Promise<boolean> | boolean;
  onGuardar?: (id: string, nombre: string, precio: string) => Promise<boolean> | boolean;
  onEditar: (id: string, cambios: { activo: boolean }) => void;
  onEditandoId?: (id: string | null) => void;
  /** Atajo que espera confirmación para eliminarse (lo maneja `PantallaAtajos`). */
  confirmandoEliminarId?: string | null;
  onConfirmarEliminar?: (id: string | null) => void;
  onEliminar?: (id: string) => void;
}) {
  const g = t.gestionAtajos;
  return (
    <div className="flex flex-col gap-5">
      <p className="max-w-prose text-text-muted">{g.intro}</p>
      <section aria-label={g.nuevo} className="papel flex flex-col gap-3 p-4">
        <h2 className="cartel text-2xl">{g.nuevo}</h2>
        <Formulario t={g} etiquetaEnviar={g.crear} pendiente={pendiente} onEnviar={onCrear} vaciar />
        {error && (
          <p role="alert" className="font-semibold text-danger">
            {error}
          </p>
        )}
      </section>
      {atajos.length === 0 ? (
        <div className="rounded-xl border border-dashed border-ornament p-5 text-center text-text-muted">
          <b className="cartel mb-1 block text-xl text-text">{g.vacioTitulo}</b>
          {g.vacioTexto}
        </div>
      ) : (
        <ul aria-label={g.lista} className="flex flex-col gap-3">
          {atajos.map((a) => (
            <li key={a._id} className="papel flex flex-col gap-3 p-4">
              {editandoId === a._id && onGuardar ? (
                <Formulario
                  t={g}
                  inicial={a}
                  etiquetaEnviar={g.guardar}
                  pendiente={pendiente}
                  onEnviar={(n, p) => onGuardar(a._id, n, p)}
                  onCancelar={() => onEditandoId?.(null)}
                  vaciar={false}
                />
              ) : (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <div className="min-w-0 flex-1">
                    <span className="block leading-tight font-semibold">{a.nombre}</span>
                    <span className="text-lg font-extrabold tabular-nums">{formatearPesos(a.precio)}</span>
                    {!a.activo && <span className="ml-2 text-sm font-semibold text-text-muted">{g.inactivo}</span>}
                  </div>
                  <button type="button" className={accionFila} aria-label={rellenar(g.editarAtajo, { nombre: a.nombre })} onClick={() => onEditandoId?.(a._id)}>
                    {g.editar}
                  </button>
                  <button
                    type="button"
                    className={accionFila}
                    aria-label={rellenar(a.activo ? g.desactivarAtajo : g.activarAtajo, { nombre: a.nombre })}
                    onClick={() => onEditar(a._id, { activo: !a.activo })}
                  >
                    {a.activo ? g.desactivar : g.activar}
                  </button>
                  {confirmandoEliminarId === a._id ? (
                    <>
                      <span className="font-semibold">{rellenar(g.confirmarEliminar, { nombre: a.nombre })}</span>
                      <button type="button" className={botonPeligro} disabled={pendiente} onClick={() => onEliminar?.(a._id)}>
                        {g.siEliminar}
                      </button>
                      <button type="button" className={botonSecundario} onClick={() => onConfirmarEliminar?.(null)}>
                        {g.volver}
                      </button>
                    </>
                  ) : (
                    <button type="button" className={botonPeligro} disabled={pendiente} aria-label={rellenar(g.eliminarAtajo, { nombre: a.nombre })} onClick={() => onConfirmarEliminar?.(a._id)}>
                      {g.eliminar}
                    </button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
