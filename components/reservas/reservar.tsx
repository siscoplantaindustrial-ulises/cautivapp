"use client";

import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import type { BarCopy } from "@/bars";
import { botonPrincipal, botonSecundario, campo, etiqueta, tarjeta } from "@/components/acceso/estilos";
import { api } from "@/convex/_generated/api";
import { PERSONAS_MAX, PERSONAS_MIN } from "@/convex/_lib/reservas";
import { rellenar } from "@/lib/acceso/personal";
import { useAhora } from "@/lib/viandas/ahora";
import { alternativasDeError, type Alternativa } from "@/lib/reservas-panel/formulario";
import { convertirReservaPublica, esSinCupo, mensajeDeReserva, personasDeTexto, rangoDeFechas, rotuloFecha, rutaReserva, type RangoFechas } from "@/lib/reservas/reservar";

type Textos = BarCopy["reservas"];

/**
 * S1 S2 S3 S5: formulario público de reserva. Una fecha y cualquier minuto de la ventana nocturna (entrada de hora,
 * grande para el celular); dice si el grupo entra esa noche (nunca cuántas mesas quedan). Sin cuenta: nombre y teléfono; al terminar, va a su enlace propio.
 */
export function Reservar({ t, zona }: { t: Textos; zona: string }) {
  const router = useRouter();
  const crear = useMutation(api.reservas.crear);
  // El reloj se lee después de montar (nunca durante el render): hasta entonces no hay rango.
  const ahora = useAhora();
  const rango = useMemo<RangoFechas | null>(() => (ahora === null ? null : rangoDeFechas(ahora, zona)), [ahora, zona]);

  const [fecha, setFecha] = useState("");
  const [hora, setHora] = useState("");
  const [personas, setPersonas] = useState("2");
  const [nombre, setNombre] = useState("");
  const [telefono, setTelefono] = useState("");
  const [observaciones, setObservaciones] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sinCupo, setSinCupo] = useState<Alternativa[] | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [creada, setCreada] = useState<string | null>(null);
  const cantidad = personasDeTexto(personas);
  const disponibilidad = useQuery(api.reservas.disponibilidad, fecha === "" || cantidad === null ? "skip" : { fecha, personas: cantidad });
  const ventana = disponibilidad === undefined ? null : { desde: disponibilidad.desde, hasta: disponibilidad.hasta };

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (enviando || rango === null) return;
    setError(null);
    setSinCupo(null);
    const r = convertirReservaPublica({ fecha, hora, personas, nombre, telefono, observaciones }, rango, ventana);
    if (!r.ok) {
      setError(r.mensaje);
      return;
    }
    setEnviando(true);
    try {
      const { token } = await crear(r.valor);
      // The reservation exists now: from here a failure must never reopen the form (a retry would book twice).
      setCreada(token);
      try {
        router.push(`${rutaReserva(token)}?nueva=1`);
      } catch {
        // The link below still takes the diner to the reservation.
      }
    } catch (err) {
      if (esSinCupo(err)) setSinCupo(alternativasDeError(err));
      else setError(mensajeDeReserva(err, t.errorGenerico));
      setEnviando(false);
    }
  }

  function elegir(a: Alternativa) {
    setFecha(a.fecha);
    setSinCupo(null);
    setError(null);
  }

  return (
    <form onSubmit={enviar} noValidate className="flex flex-col gap-5" aria-label={t.titulo}>
      <div className={`${tarjeta} flex flex-col gap-5 lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-6 lg:p-8`}>
        <label className={etiqueta}>
          {t.form.fecha}
          <input
            type="date"
            className={campo}
            min={rango?.min}
            max={rango?.max}
            value={fecha}
            onChange={(e) => {
              setFecha(e.target.value);
              setSinCupo(null);
            }}
          />
        </label>

        <div className="flex flex-col gap-2 lg:order-first lg:col-span-2">
          {fecha === "" || cantidad === null ? (
            <p className="text-sm text-text-muted">{t.form.elegirFecha}</p>
          ) : disponibilidad === undefined ? (
            <p role="status" className="text-sm text-text-muted">
              {t.cargando}
            </p>
          ) : !disponibilidad.abierta ? (
            <p role="status" className="font-semibold">
              {t.form.cerrada}
            </p>
          ) : (
            <p role="status" className="font-semibold">
              {disponibilidad.entra ? t.form.hayLugar : rellenar(t.form.sinLugarPara, { n: cantidad })}
            </p>
          )}
        </div>

        <label className={etiqueta}>
          {t.form.hora}
          <input
            type="time"
            step={60}
            className={`${campo} min-h-14 text-2xl font-bold tabular-nums`}
            min={disponibilidad?.desde}
            max={disponibilidad?.hasta}
            value={hora}
            onChange={(e) => {
              setHora(e.target.value);
              setSinCupo(null);
            }}
          />
          {disponibilidad !== undefined && (
            <span className="text-xs font-normal">{rellenar(t.form.horaAyuda, { desde: disponibilidad.desde, hasta: disponibilidad.hasta })}</span>
          )}
        </label>

        <label className={etiqueta}>
          {t.form.personas}
          <input
            className={campo}
            type="number"
            inputMode="numeric"
            min={PERSONAS_MIN}
            max={PERSONAS_MAX}
            step={1}
            autoComplete="off"
            value={personas}
            onChange={(e) => setPersonas(e.target.value)}
          />
          <span className="text-xs font-normal">{t.form.personasAyuda}</span>
        </label>
        <label className={etiqueta}>
          {t.form.nombre}
          <input className={campo} autoComplete="name" maxLength={60} value={nombre} onChange={(e) => setNombre(e.target.value)} />
        </label>
        <label className={etiqueta}>
          {t.form.telefono}
          <input className={campo} type="tel" inputMode="tel" maxLength={30} autoComplete="tel" value={telefono} onChange={(e) => setTelefono(e.target.value)} />
          <span className="text-xs font-normal">{t.form.telefonoAyuda}</span>
        </label>
        <label className={`${etiqueta} lg:col-span-2`}>
          {t.form.observaciones}
          <textarea className={`${campo} min-h-24 py-2`} maxLength={300} value={observaciones} onChange={(e) => setObservaciones(e.target.value)} />
          <span className="text-xs font-normal">{t.form.observacionesAyuda}</span>
        </label>
      </div>

      {error !== null && (
        <p role="alert" className="rounded-xl bg-danger px-3 py-2 font-semibold text-bg">
          {error}
        </p>
      )}

      {sinCupo !== null && (
        <div role="alert" className={`${tarjeta} flex flex-col gap-3`}>
          <p className="cartel text-2xl">{t.sinCupo.titulo}</p>
          <p>{sinCupo.length > 0 ? `${t.sinCupo.texto} ${t.sinCupo.cercanas}` : `${t.sinCupo.texto} ${t.sinCupo.sinAlternativas}`}</p>
          <ul className="flex flex-col gap-2">
            {sinCupo.map((a) => (
              <li key={a.fecha} className="flex flex-col gap-2">
                <span className="cifras font-semibold">
                  {rellenar(t.sinCupo.alternativa, { fecha: rotuloFecha(a.fecha) })}
                </span>
                <button type="button" className={botonSecundario} onClick={() => elegir(a)}>
                  {t.sinCupo.elegir}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {creada !== null && (
        <p role="status" className="font-semibold">
          Tu reserva está hecha.{" "}
          <Link className="underline" href={`${rutaReserva(creada)}?nueva=1`}>
            Abrila acá
          </Link>
        </p>
      )}

      <button type="submit" className={`${botonPrincipal} min-h-14 text-lg lg:self-end lg:px-12`} disabled={enviando || rango === null}>
        {enviando ? t.form.reservando : t.form.reservar}
      </button>
    </form>
  );
}
