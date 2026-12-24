"use client";

import type { textosVentaRapida } from "@/bars/la-cautiva/textos-venta-rapida";
import { botonPrincipal, botonSecundario } from "@/components/acceso/estilos";
import { Dialogo } from "@/components/panel/dialogo";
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
    <div className="flex flex-col gap-4 px-5 pt-5">
      <h2 className="cartel text-2xl">
        {t.cierre.titulo}
      </h2>
      <p className="text-text-muted">
        {t.cierre.intro}
      </p>
      <ListadoVenta datos={datos} zonaHoraria={zonaHoraria} t={t} titulo={t.listado.titulo} compacto />
      <div className="sticky bottom-0 flex flex-wrap justify-between gap-2 border-t border-rule bg-bg py-3">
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
 * S4: en el `Dialogo` del panel (atrapa el foco y lo devuelve a "Cerrar"). El estado lo manda `abierto`;
 * Esc cancela (salvo mientras cierra) y nunca cierra el turno.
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
  if (!abierto) return null;
  return (
    <Dialogo etiqueta={contenido.t.cierre.titulo} alCerrar={() => !cerrando && contenido.onCancelar()}>
      <ContenidoCierre {...contenido} cerrando={cerrando} />
    </Dialogo>
  );
}
