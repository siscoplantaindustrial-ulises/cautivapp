"use client";

import { useMutation } from "convex/react";
import type { BarCopy } from "@/bars";
import { TEXTOS_COBRO_MESA as t } from "@/bars/la-cautiva/textos-cobro-mesa";
import { botonPrincipal, insignia, insigniaAcento, tarjeta } from "@/components/acceso/estilos";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { formatearPesos } from "@/lib/carta/dinero";
import { puedeCerrarPagada, type ResumenMesa } from "@/lib/cobro-mesa/cobro-mesa";

/** pago-en-mesa S12: lo pagado, lo que está en proceso o reservado por comensales, lo que falta y la división. */
export function EstadoCobroMesa({ resumen, pagado }: { resumen: ResumenMesa; pagado: number }) {
  const d = resumen.division;
  return (
    <section aria-label={t.estado.titulo} className={`${tarjeta} flex flex-col gap-2`}>
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-semibold">{t.estado.titulo}</h3>
        {resumen.pagada && <span className={insigniaAcento}>{t.pagada.insignia}</span>}
      </div>
      <dl className="cifras flex flex-col gap-1">
        <Fila nombre={t.estado.pagado} valor={formatearPesos(pagado)} />
        {resumen.enProceso > 0 && <Fila nombre={t.estado.enProceso} valor={formatearPesos(resumen.enProceso)} />}
        {resumen.reservado > 0 && <Fila nombre={t.estado.reservado} valor={formatearPesos(resumen.reservado)} />}
        <Fila nombre={t.estado.falta} valor={formatearPesos(resumen.falta)} fuerte />
      </dl>
      {d !== null && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-text-muted">
          <span className={insignia}>{t.estado.dividida(d.partes)}</span>
          <span>{t.estado.faltanPartes(d.faltan, d.partes)}</span>
        </p>
      )}
      {resumen.hayPagoEnCurso && <p role="status" className="text-sm font-semibold">{t.estado.enProcesoAyuda}</p>}
    </section>
  );
}

function Fila({ nombre, valor, fuerte }: { nombre: string; valor: string; fuerte?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 ${fuerte ? "font-semibold" : ""}`}>
      <dt>{nombre}</dt>
      <dd>{valor}</dd>
    </div>
  );
}

/** S12 (L2): con la mesa pagada, el mozo la cierra con un toque; el servidor lo frena si hay algo en proceso y se muestra su mensaje. */
export function CerrarMesaPagada({ sessionId, resumen, permisos, copy }: { sessionId: string; resumen: ResumenMesa; permisos: readonly string[]; copy: BarCopy }) {
  const cerrar = useMutation(api.mesas.cerrar);
  const accion = useAccion(copy.erroresApi);
  if (!puedeCerrarPagada(resumen, permisos)) return null;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-text-muted">{t.pagada.ayuda}</p>
      <Avisos error={accion.error} hecho={null} />
      <button
        type="button"
        className={`${botonPrincipal} min-h-12 w-full`}
        disabled={accion.pendiente}
        onClick={() => accion.correr(() => cerrar({ sessionId: sessionId as Id<"tableSessions"> }), t.pagada.hecho)}
      >
        {accion.pendiente ? t.pagada.cerrando : t.pagada.cerrar}
      </button>
    </div>
  );
}
