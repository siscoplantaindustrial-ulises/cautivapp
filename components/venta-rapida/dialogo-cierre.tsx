"use client";

import { useEffect, useRef } from "react";
import type { textosVentaRapida } from "@/bars/la-cautiva/textos-venta-rapida";
import { botonPrincipal, botonSecundario } from "@/components/acceso/estilos";
import type { DatosListado } from "@/lib/venta-rapida/listado";
import { ListadoVenta } from "./listado-venta";

type Textos = typeof textosVentaRapida;

/** S4: lo que se ve al cerrar: el listado de lo vendido (vista previa, sin horario de cierre) y Cancelar / Confirmar. */
export function ContenidoCierre({
  datos,
  zonaHoraria,
  t,
  cerrando,
  onConfirmar,
  onCancelar,
}: {
  datos: DatosListado;
  zonaHoraria: string;
  t: Textos;
  cerrando: boolean;
  onConfirmar: () => void;
  onCancelar: () => void;
}) {
  return (
    <div className="flex max-h-[85dvh] flex-col gap-4 overflow-y-auto p-5">
      <h2 id="dialogo-cierre-titulo" className="cartel text-3xl">
        {t.cierre.titulo}
      </h2>
      <p id="dialogo-cierre-texto" className="text-text-muted">
        {t.cierre.intro} {t.cierre.cierreAl}
      </p>
      <ListadoVenta datos={datos} zonaHoraria={zonaHoraria} t={t} titulo={t.listado.titulo} compacto />
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className={botonSecundario} disabled={cerrando} onClick={onCancelar}>
          {t.cierre.cancelar}
        </button>
        <button type="button" className={botonPrincipal} disabled={cerrando} onClick={onConfirmar}>
          {cerrando ? t.cierre.cerrando : t.cierre.confirmar}
        </button>
      </div>
    </div>
  );
}

/**
 * S4: <dialog> nativo en modal: el navegador atrapa el foco, lo devuelve a "Cerrar" al cerrarse y Esc dispara `cancel`.
 * El estado lo manda `abierto`; Esc cancela (salvo mientras cierra) y nunca cierra el turno.
 */
export function DialogoCierre({
  abierto,
  cerrando,
  ...contenido
}: {
  abierto: boolean;
  cerrando: boolean;
  datos: DatosListado;
  zonaHoraria: string;
  t: Textos;
  onConfirmar: () => void;
  onCancelar: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (abierto && !d.open) d.showModal();
    if (!abierto && d.open) d.close();
  }, [abierto]);
  return (
    <dialog
      ref={ref}
      aria-labelledby="dialogo-cierre-titulo"
      aria-describedby="dialogo-cierre-texto"
      onCancel={(e) => {
        e.preventDefault();
        if (!cerrando) contenido.onCancelar();
      }}
      className="papel m-auto w-[min(42rem,calc(100vw-1.5rem))] p-0 text-text backdrop:bg-black/60"
    >
      {abierto && <ContenidoCierre {...contenido} cerrando={cerrando} />}
    </dialog>
  );
}
