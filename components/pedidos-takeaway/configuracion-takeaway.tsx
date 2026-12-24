"use client";

import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import type { MensajesApi } from "@/bars";
import { botonPrincipal, campo, etiqueta } from "@/components/acceso/estilos";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { EncabezadoPanel, EncabezadoSeccion, botonTexto, pantallaPanel } from "@/components/panel/piezas";
import { api } from "@/convex/_generated/api";
import {
  DIAS,
  ORDEN_DIAS,
  agregarFranja,
  convertirFormulario,
  descripcionFranja,
  franjasDelDia,
  quitarFranja,
  type Franja,
} from "@/lib/pedidos-takeaway/logica";

/** S4 + L2: horario por día (varias franjas, pueden pasar la medianoche) y tiempos. */
export function ConfiguracionTakeAway({ mensajes }: { mensajes: MensajesApi }) {
  const config = useQuery(api.takeaway.configuracion, {});
  if (config === undefined) {
    return (
      <p role="status" className="text-text-muted">
        Cargando…
      </p>
    );
  }
  return <Formulario inicial={config} mensajes={mensajes} />;
}

function Formulario({
  inicial,
  mensajes,
}: {
  inicial: {
    horario: Franja[];
    preparacionMinutos: number;
    anticipacionMinutos: number;
  };
  mensajes: MensajesApi;
}) {
  const guardar = useMutation(api.takeaway.guardarConfiguracion);
  const accion = useAccion(mensajes);
  const [horario, setHorario] = useState<Franja[]>(() => inicial.horario.map((f) => ({ ...f })));
  const [preparacion, setPreparacion] = useState(String(inicial.preparacionMinutos));
  const [anticipacion, setAnticipacion] = useState(String(inicial.anticipacionMinutos));
  const [local, setLocal] = useState<string | null>(null);

  function cambiar(indice: number, parte: Partial<Franja>) {
    setHorario((h) => h.map((f, i) => (i === indice ? { ...f, ...parte } : f)));
  }

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const r = convertirFormulario({ horario, preparacion, anticipacion });
    if (!r.ok) {
      setLocal(r.mensaje);
      return;
    }
    setLocal(null);
    await accion.correr(() => guardar(r.valor), "Configuración guardada.");
  }

  return (
    // El hueco de abajo deja ver los últimos campos por encima de la barra de Guardar.
    <form onSubmit={enviar} className={`${pantallaPanel} pb-20`}>
      <EncabezadoPanel titulo="Configurar take away">
        <Link href="/panel/pedidos" className={botonTexto}>
          Volver a pedidos
        </Link>
      </EncabezadoPanel>

      <div className="grid max-w-xl grid-cols-2 items-end gap-3">
        <label className={etiqueta}>
          Minutos de preparación
          <input className={`${campo} cifras`} inputMode="numeric" value={preparacion} onChange={(e) => setPreparacion(e.target.value)} />
        </label>
        <label className={etiqueta}>
          Minutos de anticipación mínima
          <input className={`${campo} cifras`} inputMode="numeric" value={anticipacion} onChange={(e) => setAnticipacion(e.target.value)} />
        </label>
      </div>

      <section aria-labelledby="horario-takeaway">
        <EncabezadoSeccion id="horario-takeaway" titulo="Horario de take away" />
        <ul>
          {ORDEN_DIAS.map((dia) => {
            const franjas = franjasDelDia(horario, dia);
            return (
              <li key={dia} className="grid gap-x-4 border-b border-rule px-2 py-2 sm:grid-cols-[7rem_minmax(0,1fr)]">
                <h3 className="flex min-h-12 items-center font-semibold">{DIAS[dia]}</h3>
                <div className="flex min-w-0 flex-wrap items-center gap-x-6 gap-y-2">
                  {franjas.length === 0 && <span className="text-text-muted">Cerrado</span>}
                  {franjas.map(({ franja, indice }) => (
                    <div key={indice} className="flex w-full flex-wrap items-center gap-x-2 sm:w-auto">
                      <input
                        type="time"
                        aria-label={`Desde, ${DIAS[dia]}`}
                        className={`${campo} cifras min-w-0 flex-1 px-2! sm:w-32 sm:flex-none`}
                        value={franja.desde}
                        onChange={(e) => cambiar(indice, { desde: e.target.value })}
                      />
                      <span aria-hidden="true" className="text-text-muted">
                        –
                      </span>
                      <input
                        type="time"
                        aria-label={`Hasta, ${DIAS[dia]}`}
                        className={`${campo} cifras min-w-0 flex-1 px-2! sm:w-32 sm:flex-none`}
                        value={franja.hasta}
                        onChange={(e) => cambiar(indice, { hasta: e.target.value })}
                      />
                      <button
                        type="button"
                        className={`${botonTexto} min-w-11 justify-center`}
                        aria-label={`Quitar franja del ${DIAS[dia]}`}
                        onClick={() => setHorario((h) => quitarFranja(h, indice))}
                      >
                        ✕
                      </button>
                      {descripcionFranja(franja) && <span className="w-full text-sm text-text-muted">{descripcionFranja(franja)}</span>}
                    </div>
                  ))}
                  <button
                    type="button"
                    className={botonTexto}
                    aria-label={`Agregar franja al ${DIAS[dia]}`}
                    onClick={() => setHorario((h) => agregarFranja(h, dia))}
                  >
                    + Agregar
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Fija y no `sticky`: el `overflow-hidden` del marco la dejaría al final de la página. */}
      <div className="fixed inset-x-0 bottom-[calc(3.625rem+env(safe-area-inset-bottom))] z-30 flex flex-wrap items-center justify-end gap-x-4 gap-y-1 border-t border-rule bg-bg px-4 py-3 md:bottom-0 md:left-60 md:px-10">
        <div className="mr-auto min-w-0">
          <Avisos error={local ?? accion.error} hecho={accion.hecho} />
        </div>
        <button type="submit" className={botonPrincipal} disabled={accion.pendiente}>
          Guardar
        </button>
      </div>
    </form>
  );
}
