"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useEffect, useState } from "react";
import type { BarCopy, MensajesApi } from "@/bars";
import { botonPeligro, botonPrincipal, botonSecundario, campo } from "@/components/acceso/estilos";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { Menu } from "@/components/panel/menu";
import { botonTexto, Estado, filaPanel, Ventana } from "@/components/panel/piezas";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { rellenar } from "@/lib/acceso/personal";
import { accionesDe, hoyDelBar, moverDia, ordenarPorHora, resumenDeNoche } from "@/lib/reservas-panel/agenda";

type Textos = BarCopy["reservasPanel"];
type Reserva = FunctionReturnType<typeof api.reservasPanel.agenda>["reservas"][number];

const TONOS = { pendiente: "atento", confirmada: "apagado", rechazada: "apagado", cancelada: "apagado", finalizada: "bien", no_presentada: "mal" } as const;
const flecha = "flex size-12 items-center justify-center rounded-xl border border-rule text-xl";

/** Agenda de una noche: mesas ocupadas / total y las reservas ordenadas por hora. */
export function Agenda({
  fecha,
  onFecha,
  zonaHoraria,
  t,
  mensajes,
}: {
  fecha: string;
  onFecha: (f: string) => void;
  zonaHoraria: string;
  t: Textos;
  mensajes: MensajesApi;
}) {
  const agenda = useQuery(api.reservasPanel.agenda, { fecha });
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setAhora(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  const hoy = hoyDelBar(ahora, zonaHoraria);
  const noche = agenda === undefined ? null : resumenDeNoche(agenda);
  const reservas = agenda === undefined ? [] : ordenarPorHora(agenda.reservas);

  return (
    <section className="flex max-w-3xl flex-col gap-4" aria-label={t.pestanas.agenda}>
      <div className="flex items-center gap-2">
        <button type="button" className={flecha} aria-label={t.agenda.anterior} onClick={() => onFecha(moverDia(fecha, -1))}>
          ‹
        </button>
        <input
          type="date"
          className={`${campo} min-w-0 flex-1 sm:max-w-52`}
          aria-label={t.agenda.dia}
          value={fecha}
          onChange={(e) => e.target.value !== "" && onFecha(e.target.value)}
        />
        <button type="button" className={flecha} aria-label={t.agenda.siguiente} onClick={() => onFecha(moverDia(fecha, 1))}>
          ›
        </button>
        <button type="button" className={botonTexto} disabled={fecha === hoy} onClick={() => onFecha(hoy)}>
          {t.agenda.hoy}
        </button>
      </div>

      {agenda === undefined || noche === null ? (
        <p role="status" className="text-text-muted">
          {t.cargando}
        </p>
      ) : (
        <div className="flex flex-col">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 pb-2 tabular-nums">
            <p className="font-semibold">
              {rellenar(t.agenda.ocupacion, { ocupadas: noche.mesasOcupadas, mesas: noche.mesas })} · {rellenar(t.agenda.libres, { n: noche.libres })}
            </p>
            <p className="text-sm text-text-muted">{rellenar(t.agenda.horario, { desde: agenda.desde, hasta: agenda.hasta })}</p>
          </div>
          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={noche.mesas}
            aria-valuenow={Math.min(noche.mesasOcupadas, noche.mesas)}
            aria-label={rellenar(t.agenda.ocupacion, { ocupadas: noche.mesasOcupadas, mesas: noche.mesas })}
            className="h-1 overflow-hidden rounded-full bg-rule"
          >
            <div className="h-full bg-accion" style={{ width: `${noche.porcentaje}%` }} />
          </div>
          {reservas.length === 0 ? (
            <p role="status" className="py-8 text-text-muted">
              {t.agenda.vacio}
            </p>
          ) : (
            <ul className="flex flex-col">
              {reservas.map((r) => (
                <FilaReserva key={r.id} r={r} ahora={ahora} esHoy={fecha === hoy} t={t} mensajes={mensajes} />
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

function FilaReserva({ r, ahora, esHoy, t, mensajes }: { r: Reserva; ahora: number; esHoy: boolean; t: Textos; mensajes: MensajesApi }) {
  const llegada = useMutation(api.reservasPanel.marcarLlegada);
  const noPresentada = useMutation(api.reservasPanel.marcarNoPresentada);
  const cancelar = useMutation(api.reservasPanel.cancelar);
  const accion = useAccion(mensajes);
  const [cancelando, setCancelando] = useState(false);
  const id = r.id as Id<"reservations">;
  const acciones = accionesDe(r, ahora);
  // En el celular el botón va debajo de los datos, para no apretar el nombre.
  const conBoton = acciones.includes("llegada");
  const a = t.agenda.acciones;
  const estado = t.agenda.estados[r.estado as keyof typeof t.agenda.estados] ?? r.estado;

  return (
    <li className={`${filaPanel} grid items-center gap-x-3 sm:grid-cols-[3.25rem_minmax(0,1fr)_auto] ${conBoton ? "grid-cols-[3.25rem_minmax(0,1fr)]" : "grid-cols-[3.25rem_minmax(0,1fr)_auto]"}`}>
      <p className="cifras self-start font-bold tabular-nums">{r.hora}</p>
      <div className="min-w-0 [overflow-wrap:anywhere]">
        <p className="font-semibold">{r.nombre}</p>
        <p className="text-sm tabular-nums text-text-muted">
          {r.personas === 1 ? t.agenda.personas.uno : rellenar(t.agenda.personas.otros, { n: r.personas })} ·{" "}
          {r.mesas === 1 ? t.agenda.mesasReserva.una : rellenar(t.agenda.mesasReserva.otras, { n: r.mesas })}
        </p>
        <Estado tono={TONOS[r.estado as keyof typeof TONOS] ?? "apagado"}>{estado}</Estado>
        {r.observaciones !== null && (
          <p className="text-sm break-words text-text-muted">
            <span className="font-semibold">{t.agenda.observaciones}: </span>
            {r.observaciones}
          </p>
        )}
      </div>
      <div className={`flex items-center justify-between gap-1 sm:col-start-auto ${conBoton ? "col-start-2" : ""}`}>
        {conBoton && (
          <button
            type="button"
            // Dorado solo la noche en curso: en otros días la lista es para consultar.
            className={`${esHoy ? botonPrincipal : botonSecundario} px-3`}
            aria-label={rellenar(a.llegadaDe, { nombre: r.nombre })}
            disabled={accion.pendiente}
            onClick={() => accion.correr(() => llegada({ reservationId: id }), t.agenda.hecho.llegada)}
          >
            {a.llegada}
          </button>
        )}
        <Menu
          etiqueta={rellenar(t.agenda.opciones, { nombre: r.nombre })}
          claseBoton={`${botonTexto} min-w-11 justify-center`}
          deshabilitado={accion.pendiente}
          opciones={[
            ...(acciones.includes("noPresentada")
              ? [{ texto: a.noPresentada, alElegir: () => void accion.correr(() => noPresentada({ reservationId: id }), t.agenda.hecho.noPresentada) }]
              : []),
            { texto: rellenar(a.llamar, { telefono: r.telefono }), alElegir: () => window.location.assign(`tel:${r.telefono}`) },
            ...(acciones.includes("cancelar") ? [{ texto: a.cancelar, alElegir: () => setCancelando(true), peligro: true }] : []),
          ]}
        >
          ⋯
        </Menu>
      </div>
      {/* El cambio de estado se ve en la fila: el aviso de éxito queda para lectores de pantalla. */}
      <p role="status" className="sr-only">
        {accion.hecho}
      </p>
      {accion.error && !cancelando && (
        <div className="col-span-full">
          <Avisos error={accion.error} hecho={null} />
        </div>
      )}
      {cancelando && acciones.includes("cancelar") && (
        <Ventana titulo={a.cancelar} alCerrar={() => setCancelando(false)}>
          <p className="font-semibold break-words">{rellenar(a.confirmarCancelar, { nombre: r.nombre })}</p>
          <Avisos error={accion.error} hecho={null} />
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className={botonSecundario} onClick={() => setCancelando(false)}>
              {a.volver}
            </button>
            <button
              type="button"
              className={botonPeligro}
              disabled={accion.pendiente}
              onClick={async () => {
                if (await accion.correr(() => cancelar({ reservationId: id }), t.agenda.hecho.cancelada)) setCancelando(false);
              }}
            >
              {a.si}
            </button>
          </div>
        </Ventana>
      )}
    </li>
  );
}
