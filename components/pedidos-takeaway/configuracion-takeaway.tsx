"use client";

import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import type { MensajesApi } from "@/bars";
import { botonPeligro, botonPrincipal, botonSecundario, campo, etiqueta, tarjeta } from "@/components/acceso/estilos";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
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
      <p role="status" className="p-4 text-text-muted">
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
    <form onSubmit={enviar} className="flex max-w-3xl flex-col gap-6 p-4 sm:p-6 xl:max-w-none">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h1 className="cartel text-4xl">Configurar take away</h1>
        <Link href="/panel/pedidos" className="font-semibold underline">
          Volver a pedidos
        </Link>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:max-w-3xl">
        <label className={etiqueta}>
          Minutos de preparación
          <input className={campo} inputMode="numeric" value={preparacion} onChange={(e) => setPreparacion(e.target.value)} />
        </label>
        <label className={etiqueta}>
          Minutos de anticipación mínima
          <input className={campo} inputMode="numeric" value={anticipacion} onChange={(e) => setAnticipacion(e.target.value)} />
        </label>
      </div>

      <fieldset className="flex flex-col gap-4 xl:grid xl:grid-cols-2 2xl:grid-cols-3">
        <legend className="text-lg font-bold">Horario de take away</legend>
        <p className="text-sm text-text-muted xl:col-span-full">
          Sin franjas el take away queda cerrado. Una franja puede terminar después de la medianoche.
        </p>
        {ORDEN_DIAS.map((dia) => (
          <div key={dia} className={`${tarjeta} flex flex-col gap-3`}>
            <p className="font-semibold">{DIAS[dia]}</p>
            {franjasDelDia(horario, dia).map(({ franja, indice }) => (
              <div key={indice} className="flex flex-wrap items-end gap-3">
                <label className={etiqueta}>
                  Desde
                  <input type="time" className={campo} value={franja.desde} onChange={(e) => cambiar(indice, { desde: e.target.value })} />
                </label>
                <label className={etiqueta}>
                  Hasta
                  <input type="time" className={campo} value={franja.hasta} onChange={(e) => cambiar(indice, { hasta: e.target.value })} />
                </label>
                <button
                  type="button"
                  className={botonPeligro}
                  aria-label={`Quitar franja del ${DIAS[dia]}`}
                  onClick={() => setHorario((h) => quitarFranja(h, indice))}
                >
                  Quitar
                </button>
                {descripcionFranja(franja) && <span className="text-sm text-text-muted">{descripcionFranja(franja)}</span>}
              </div>
            ))}
            <div>
              <button type="button" className={botonSecundario} onClick={() => setHorario((h) => agregarFranja(h, dia))}>
                Agregar franja
              </button>
            </div>
          </div>
        ))}
      </fieldset>

      <div className="flex flex-col gap-3">
        <div>
          <button type="submit" className={botonPrincipal} disabled={accion.pendiente}>
            Guardar
          </button>
        </div>
        <Avisos error={local ?? accion.error} hecho={accion.hecho} />
      </div>
    </form>
  );
}
