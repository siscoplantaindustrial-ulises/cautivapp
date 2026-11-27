"use client";

import { useMutation, useQuery } from "convex/react";
import { useState, type FormEvent } from "react";
import type { BarCopy, MensajesApi } from "@/bars";
import { botonPrincipal, botonSecundario, campo, etiqueta, tarjeta } from "@/components/acceso/estilos";
import { Avisos } from "@/components/acceso/use-accion";
import { api } from "@/convex/_generated/api";
import { mensajeDeError } from "@/lib/acceso/errores";
import { rellenar } from "@/lib/acceso/personal";
import { alternativasDeError, convertirReserva, type Alternativa } from "@/lib/reservas-panel/formulario";

type Textos = BarCopy["reservasPanel"];

/** S6: reserva que llega por teléfono. La franja sale de la disponibilidad; sin cupo, el servidor ofrece las cercanas. */
export function FormularioReserva({ fechaInicial, t, mensajes }: { fechaInicial: string; t: Textos; mensajes: MensajesApi }) {
  const crear = useMutation(api.reservasPanel.crear);
  const [fecha, setFecha] = useState(fechaInicial);
  const [hora, setHora] = useState("");
  const [personas, setPersonas] = useState("");
  const [nombre, setNombre] = useState("");
  const [telefono, setTelefono] = useState("");
  const [observaciones, setObservaciones] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [hecho, setHecho] = useState<string | null>(null);
  const [alternativas, setAlternativas] = useState<Alternativa[]>([]);
  const [pendiente, setPendiente] = useState(false);
  const disponibilidad = useQuery(api.reservas.disponibilidad, fecha === "" ? "skip" : { fecha });

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setHecho(null);
    setError(null);
    setAlternativas([]);
    const r = convertirReserva({ fecha, hora, personas, nombre, telefono, observaciones });
    if (!r.ok) {
      setError(r.mensaje);
      return;
    }
    setPendiente(true);
    try {
      await crear(r.valor);
      setHecho(t.nueva.guardada);
      setHora("");
      setPersonas("");
      setNombre("");
      setTelefono("");
      setObservaciones("");
    } catch (err) {
      setError(mensajeDeError(err, mensajes));
      setAlternativas(alternativasDeError(err));
    } finally {
      setPendiente(false);
    }
  }

  function usar(a: Alternativa) {
    setFecha(a.fecha);
    setHora(a.hora);
    setError(null);
    setAlternativas([]);
  }

  const franjas = disponibilidad?.franjas ?? [];
  return (
    <form onSubmit={enviar} className="flex flex-col gap-4" aria-label={t.nueva.titulo}>
      <h2 className="text-2xl font-bold">{t.nueva.titulo}</h2>
      <div className={`${tarjeta} flex flex-col gap-4`}>
        <label className={etiqueta}>
          {t.nueva.fecha}
          <input
            type="date"
            className={campo}
            value={fecha}
            onChange={(e) => {
              setFecha(e.target.value);
              setHora("");
            }}
          />
        </label>
        <label className={etiqueta}>
          {t.nueva.franja}
          <select className={campo} value={hora} onChange={(e) => setHora(e.target.value)} disabled={franjas.length === 0}>
            <option value="">{t.nueva.elegirFranja}</option>
            {franjas.map((f) => (
              <option key={f.hora} value={f.hora}>
                {rellenar(t.nueva.opcionFranja, { hora: f.hora, libre: f.libre })}
              </option>
            ))}
          </select>
        </label>
        {disponibilidad !== undefined && franjas.length === 0 && (
          <p role="status" className="text-sm text-text-muted">
            {t.nueva.sinFranjas}
          </p>
        )}
        <label className={etiqueta}>
          {t.nueva.personas}
          <input className={campo} inputMode="numeric" value={personas} onChange={(e) => setPersonas(e.target.value)} />
        </label>
        <label className={etiqueta}>
          {t.nueva.nombre}
          <input className={campo} autoComplete="off" maxLength={60} value={nombre} onChange={(e) => setNombre(e.target.value)} />
        </label>
        <label className={etiqueta}>
          {t.nueva.telefono}
          <input className={campo} type="tel" inputMode="tel" autoComplete="off" value={telefono} onChange={(e) => setTelefono(e.target.value)} />
        </label>
        <label className={etiqueta}>
          {t.nueva.observaciones}
          <textarea
            className={`${campo} min-h-24 py-2`}
            maxLength={300}
            value={observaciones}
            onChange={(e) => setObservaciones(e.target.value)}
          />
        </label>
      </div>
      <Avisos error={error} hecho={hecho} />
      {alternativas.length > 0 && (
        <div className={`${tarjeta} flex flex-col gap-3`}>
          <p className="font-semibold">{t.nueva.alternativas}</p>
          <ul className="flex flex-col gap-2">
            {alternativas.map((a) => (
              <li key={`${a.fecha}|${a.hora}`} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <span className="tabular-nums">{rellenar(t.nueva.alternativa, { fecha: a.fecha, hora: a.hora, libre: a.libre })}</span>
                <button type="button" className={botonSecundario} onClick={() => usar(a)}>
                  {t.nueva.usarAlternativa}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <button type="submit" className={botonPrincipal} disabled={pendiente}>
        {t.nueva.guardar}
      </button>
    </form>
  );
}
