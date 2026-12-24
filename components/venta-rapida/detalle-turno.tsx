"use client";

import { useQuery } from "convex/react";
import { useEffect } from "react";
import { textosVentaRapida as t } from "@/bars/la-cautiva/textos-venta-rapida";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { fechaCorta } from "@/lib/venta-rapida/listado";
import { rellenar } from "@/lib/venta-rapida/resumen";
import { BarraExportar } from "./barra-exportar";
import { LimiteDetalle } from "./limite-detalle";
import { ListadoVenta } from "./listado-venta";

/**
 * S4 S5 S8: un turno cerrado en su listado definitivo (`detalle`: el horario de cierre es el real) con Imprimir / CSV / PDF y la vuelta.
 * Sirve para el cierre recién hecho y para el detalle del historial.
 */
export function DetalleTurno(props: PropsDetalle) {
  return (
    <LimiteDetalle t={t} etiquetaVolver={props.etiquetaVolver} onVolver={props.onVolver} key={props.turnoId}>
      <Detalle {...props} />
    </LimiteDetalle>
  );
}

interface PropsDetalle {
  turnoId: string;
  zonaHoraria: string;
  nombreBar: string;
  etiquetaVolver: string;
  onVolver: () => void;
  /** Sin él, el título del historial ("Venta del dd/mm/aaaa"). */
  titulo?: string;
}

function Detalle({
  turnoId,
  zonaHoraria,
  nombreBar,
  etiquetaVolver,
  onVolver,
  titulo,
}: PropsDetalle) {
  const turno = useQuery(api.ventaRapida.detalle, { turnoId: turnoId as Id<"ventaRapidaTurnos"> });
  const listo = turno !== undefined;
  useEffect(() => {
    if (listo) document.getElementById("listado-titulo")?.focus();
  }, [listo]);
  if (turno === undefined) {
    return (
      <p role="status" className="text-text-muted">
        {t.listado.cargando}
      </p>
    );
  }
  return (
    <div className="flex w-full max-w-3xl flex-col gap-4">
      <BarraExportar datos={turno} zonaHoraria={zonaHoraria} nombreBar={nombreBar} etiquetaVolver={etiquetaVolver} onVolver={onVolver} />
      <ListadoVenta
        datos={turno}
        zonaHoraria={zonaHoraria}
        t={t}
        titulo={titulo ?? rellenar(t.listado.tituloHistorial, { fecha: fechaCorta(turno.cerradoEn, zonaHoraria) })}
      />
    </div>
  );
}
