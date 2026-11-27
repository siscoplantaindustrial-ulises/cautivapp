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
import { accionesDe, agruparPorFranja, hoyDelBar, moverDia, porcentajeOcupado } from "@/lib/reservas-panel/agenda";

type Textos = BarCopy["reservasPanel"];
type Reserva = FunctionReturnType<typeof api.reservasPanel.agenda>["reservas"][number];

/** Agenda de un día: franjas con su ocupación y las reservas de cada una, con sus acciones. */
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
  const grupos = agenda === undefined ? [] : agruparPorFranja(agenda.franjas, agenda.reservas);

  return (
    <section className="flex flex-col gap-4" aria-label={t.pestanas.agenda}>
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

      {agenda === undefined ? (
        <p role="status" className="text-text-muted">
          {t.cargando}
        </p>
      ) : grupos.length === 0 ? (
        <p role="status" className="text-text-muted">
          {t.agenda.sinFranjas}
        </p>
      ) : (
        <>
          {agenda.reservas.length === 0 && (
            <p role="status" className="text-text-muted">
              {t.agenda.vacio}
            </p>
          )}
          <ul className="flex flex-col gap-4">
            {grupos.map((g) => (
              <li key={g.hora} className={`${tarjeta} flex min-w-0 flex-col gap-3`}>
                <div className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                    <h2 className="cartel text-2xl tabular-nums">{g.hora}</h2>
                    <p className="text-sm font-semibold tabular-nums text-text-muted">
                      {g.cupo === null
                        ? t.agenda.sinFranja
                        : `${rellenar(t.agenda.ocupacion, { ocupadas: g.ocupadas, cupo: g.cupo })} · ${rellenar(t.agenda.libres, { n: g.libre ?? 0 })}`}
                    </p>
                  </div>
                  {g.cupo !== null && (
                    <div
                      role="progressbar"
                      aria-valuemin={0}
                      aria-valuemax={g.cupo}
                      aria-valuenow={Math.min(g.ocupadas, g.cupo)}
                      aria-label={rellenar(t.agenda.ocupacion, { ocupadas: g.ocupadas, cupo: g.cupo })}
                      className="h-2 overflow-hidden rounded-full bg-rule"
                    >
                      <div className="h-full bg-accion" style={{ width: `${porcentajeOcupado(g.ocupadas, g.cupo)}%` }} />
                    </div>
                  )}
                </div>
                {g.reservas.length > 0 && (
                  <ul className="flex flex-col gap-3">
                    {g.reservas.map((r) => (
                      <FilaReserva key={r.id} r={r} ahora={ahora} t={t} mensajes={mensajes} />
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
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
        <p className="min-w-0 font-semibold [overflow-wrap:anywhere]">{r.nombre}</p>
        <span className={activa ? insigniaAcento : insignia}>{estado}</span>
      </div>
      <p className="text-sm tabular-nums text-text-muted">
        {r.personas === 1 ? t.agenda.personas.uno : rellenar(t.agenda.personas.otros, { n: r.personas })} ·{" "}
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
