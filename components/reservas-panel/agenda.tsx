"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useEffect, useState } from "react";
import type { BarCopy, MensajesApi } from "@/bars";
import { botonPeligro, botonPrincipal, botonSecundario, campo, etiqueta, insignia, insigniaAcento, tarjeta } from "@/components/acceso/estilos";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { rellenar } from "@/lib/acceso/personal";
import { accionesDe, hoyDelBar, moverDia, ordenarPorHora, resumenDeNoche } from "@/lib/reservas-panel/agenda";

type Textos = BarCopy["reservasPanel"];
type Reserva = FunctionReturnType<typeof api.reservasPanel.agenda>["reservas"][number];

/** Agenda de una noche: mesas ocupadas / total y las reservas ordenadas por hora, con sus acciones. */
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
    // On a computer: the day and how full it is on the left, its reservations on the right.
    <section
      className="flex flex-col gap-4 xl:grid xl:grid-cols-[24rem_minmax(0,1fr)] xl:grid-rows-[auto_1fr] xl:items-start xl:gap-x-8 xl:[&>:nth-child(n+3)]:col-start-2 xl:[&>:nth-child(n+3)]:row-span-2 xl:[&>:nth-child(n+3)]:row-start-1"
      aria-label={t.pestanas.agenda}
    >
      <div className="grid grid-cols-[3rem_1fr_3rem] items-end gap-2 sm:grid-cols-[auto_1fr_auto_auto]">
        <button type="button" className={`${botonSecundario} px-0`} aria-label={t.agenda.anterior} onClick={() => onFecha(moverDia(fecha, -1))}>
          ‹
        </button>
        <label className={etiqueta}>
          {t.agenda.dia}
          <input type="date" className={campo} value={fecha} onChange={(e) => e.target.value !== "" && onFecha(e.target.value)} />
        </label>
        <button type="button" className={`${botonSecundario} px-0`} aria-label={t.agenda.siguiente} onClick={() => onFecha(moverDia(fecha, 1))}>
          ›
        </button>
        <button type="button" className={`${botonSecundario} col-span-3 sm:col-span-1`} disabled={fecha === hoy} onClick={() => onFecha(hoy)}>
          {t.agenda.hoy}
        </button>
      </div>

      {agenda === undefined || noche === null ? (
        <p role="status" className="text-text-muted">
          {t.cargando}
        </p>
      ) : (
        <>
          <div className={`${tarjeta} flex flex-col gap-2`}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4">
              <h2 className="cartel text-2xl tabular-nums">{rellenar(t.agenda.horario, { desde: agenda.desde, hasta: agenda.hasta })}</h2>
              <p className="text-sm font-semibold tabular-nums text-text-muted">
                {rellenar(t.agenda.ocupacion, { ocupadas: noche.mesasOcupadas, mesas: noche.mesas })} · {rellenar(t.agenda.libres, { n: noche.libres })}
              </p>
            </div>
            <div
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={noche.mesas}
              aria-valuenow={Math.min(noche.mesasOcupadas, noche.mesas)}
              aria-label={rellenar(t.agenda.ocupacion, { ocupadas: noche.mesasOcupadas, mesas: noche.mesas })}
              className="h-2 overflow-hidden rounded-full bg-rule"
            >
              <div className="h-full bg-accion" style={{ width: `${noche.porcentaje}%` }} />
            </div>
          </div>
          {reservas.length === 0 ? (
            <p role="status" className="text-text-muted">
              {t.agenda.vacio}
            </p>
          ) : (
            <ul className="flex flex-col gap-3 2xl:grid 2xl:grid-cols-2">
              {reservas.map((r) => (
                <FilaReserva key={r.id} r={r} ahora={ahora} t={t} mensajes={mensajes} />
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

function FilaReserva({ r, ahora, t, mensajes }: { r: Reserva; ahora: number; t: Textos; mensajes: MensajesApi }) {
  const llegada = useMutation(api.reservasPanel.marcarLlegada);
  const noPresentada = useMutation(api.reservasPanel.marcarNoPresentada);
  const cancelar = useMutation(api.reservasPanel.cancelar);
  const accion = useAccion(mensajes);
  const [cancelando, setCancelando] = useState(false);
  const id = r.id as Id<"reservations">;
  const acciones = accionesDe(r, ahora);
  const activa = r.estado === "confirmada" || r.estado === "pendiente";
  const estado = t.agenda.estados[r.estado as keyof typeof t.agenda.estados] ?? r.estado;

  return (
    <li className="flex min-w-0 flex-col gap-3 rounded-xl border border-rule p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="min-w-0 font-semibold [overflow-wrap:anywhere]">
          <span className="cifras tabular-nums">{r.hora}</span> · {r.nombre}
        </p>
        <span className={activa ? insigniaAcento : insignia}>{estado}</span>
      </div>
      <p className="text-sm tabular-nums text-text-muted">
        {r.personas === 1 ? t.agenda.personas.uno : rellenar(t.agenda.personas.otros, { n: r.personas })} ·{" "}
        {r.mesas === 1 ? t.agenda.mesasReserva.una : rellenar(t.agenda.mesasReserva.otras, { n: r.mesas })} ·{" "}
        <a className="underline" href={`tel:${r.telefono}`} aria-label={`${t.agenda.telefono} ${r.telefono}`}>
          {r.telefono}
        </a>
      </p>
      {r.observaciones !== null && (
        <p className="text-sm break-words text-text-muted">
          <span className="font-semibold">{t.agenda.observaciones}: </span>
          {r.observaciones}
        </p>
      )}
      {acciones.length > 0 &&
        (cancelando ? (
          <div className="flex flex-col gap-3">
            <p className="font-semibold break-words">{rellenar(t.agenda.acciones.confirmarCancelar, { nombre: r.nombre })}</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                className={botonPeligro}
                disabled={accion.pendiente}
                onClick={async () => {
                  if (await accion.correr(() => cancelar({ reservationId: id }), t.agenda.hecho.cancelada)) setCancelando(false);
                }}
              >
                {t.agenda.acciones.si}
              </button>
              <button type="button" className={botonSecundario} onClick={() => setCancelando(false)}>
                {t.agenda.acciones.volver}
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
            {acciones.includes("llegada") && (
              <button
                type="button"
                className={botonPrincipal}
                disabled={accion.pendiente}
                onClick={() => accion.correr(() => llegada({ reservationId: id }), t.agenda.hecho.llegada)}
              >
                {t.agenda.acciones.llegada}
              </button>
            )}
            {acciones.includes("noPresentada") && (
              <button
                type="button"
                className={botonSecundario}
                disabled={accion.pendiente}
                onClick={() => accion.correr(() => noPresentada({ reservationId: id }), t.agenda.hecho.noPresentada)}
              >
                {t.agenda.acciones.noPresentada}
              </button>
            )}
            {acciones.includes("cancelar") && (
              <button type="button" className={botonPeligro} disabled={accion.pendiente} onClick={() => setCancelando(true)}>
                {t.agenda.acciones.cancelar}
              </button>
            )}
          </div>
        ))}
      <Avisos error={accion.error} hecho={accion.hecho} />
    </li>
  );
}
