"use client";

import { useMutation, useQuery } from "convex/react";
import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import type { BarCopy } from "@/bars";
import { botonPrincipal, botonSecundario, campo, etiqueta, tarjeta } from "@/components/acceso/estilos";
import { api } from "@/convex/_generated/api";
import { rellenar } from "@/lib/acceso/personal";
import { useAhora } from "@/lib/viandas/ahora";
import { alternativasDeError, type Alternativa } from "@/lib/reservas-panel/formulario";
import { convertirReservaPublica, esSinCupo, mensajeDeReserva, rangoDeFechas, rotuloFecha, rutaReserva, type RangoFechas } from "@/lib/reservas/reservar";

type Textos = BarCopy["reservas"];

/** S1 S3 S5: formulario público de reserva. Sin cuenta: nombre y teléfono; al terminar, va a su enlace propio. */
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
  const disponibilidad = useQuery(api.reservas.disponibilidad, fecha === "" ? "skip" : { fecha });
  const franjas = disponibilidad?.franjas ?? [];

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (enviando || rango === null) return;
    setError(null);
    setSinCupo(null);
    const r = convertirReservaPublica({ fecha, hora, personas, nombre, telefono, observaciones }, rango);
    if (!r.ok) {
      setError(r.mensaje);
      return;
    }
    setEnviando(true);
    try {
      const { token } = await crear(r.valor);
      router.push(`${rutaReserva(token)}?nueva=1`);
    } catch (err) {
      if (esSinCupo(err)) setSinCupo(alternativasDeError(err));
      else setError(mensajeDeReserva(err, t.errorGenerico));
      setEnviando(false);
    }
  }

  function elegir(a: Alternativa) {
    setFecha(a.fecha);
    setHora(a.hora);
    setSinCupo(null);
    setError(null);
  }

  return (
    <form onSubmit={enviar} noValidate className="flex flex-col gap-5" aria-label={t.titulo}>
      <div className={`${tarjeta} flex flex-col gap-5`}>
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
              setHora("");
              setSinCupo(null);
            }}
          />
        </label>

        <fieldset className="flex flex-col gap-2">
          <legend className={etiqueta}>{t.form.franjas}</legend>
          {fecha === "" ? (
            <p className="text-sm text-text-muted">{t.form.elegirFecha}</p>
          ) : disponibilidad === undefined ? (
            <p role="status" className="text-sm text-text-muted">
              {t.cargando}
            </p>
          ) : franjas.length === 0 ? (
            <p role="status" className="font-semibold">
              {t.form.sinFranjas}
            </p>
          ) : (
            <ul className="grid grid-cols-2 gap-2">
              {franjas.map((f) => (
                <li key={f.hora}>
                  <label className="flex min-h-14 cursor-pointer flex-col items-center justify-center rounded-2xl border border-rule bg-surface px-3 py-2 text-center font-sans transition has-[:checked]:border-primary has-[:checked]:ring-2 has-[:checked]:ring-primary/25 has-[:focus-visible]:ring-2">
                    <input
                      type="radio"
                      name="franja"
                      className="sr-only"
                      value={f.hora}
                      checked={hora === f.hora}
                      onChange={() => {
                        setHora(f.hora);
                        setSinCupo(null);
                      }}
                    />
                    <span className="cifras text-xl font-bold">{f.hora}</span>
                    <span className="text-xs text-text-muted">{rellenar(t.form.libres, { libre: f.libre })}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </fieldset>

        <label className={etiqueta}>
          {t.form.personas}
          <input className={campo} inputMode="numeric" autoComplete="off" value={personas} onChange={(e) => setPersonas(e.target.value)} />
          <span className="text-xs font-normal">{t.form.personasAyuda}</span>
        </label>
        <label className={etiqueta}>
          {t.form.nombre}
          <input className={campo} autoComplete="name" maxLength={60} value={nombre} onChange={(e) => setNombre(e.target.value)} />
        </label>
        <label className={etiqueta}>
          {t.form.telefono}
          <input className={campo} type="tel" inputMode="tel" autoComplete="tel" value={telefono} onChange={(e) => setTelefono(e.target.value)} />
          <span className="text-xs font-normal">{t.form.telefonoAyuda}</span>
        </label>
        <label className={etiqueta}>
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
          <p>{sinCupo.length > 0 ? t.sinCupo.texto : `${t.sinCupo.texto} ${t.sinCupo.sinAlternativas}`}</p>
          <ul className="flex flex-col gap-2">
            {sinCupo.map((a) => (
              <li key={`${a.fecha}|${a.hora}`} className="flex flex-col gap-2">
                <span className="cifras font-semibold">
                  {rellenar(t.sinCupo.alternativa, { fecha: rotuloFecha(a.fecha), hora: a.hora, libre: a.libre })}
                </span>
                <button type="button" className={botonSecundario} onClick={() => elegir(a)}>
                  {t.sinCupo.elegir}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <button type="submit" className={`${botonPrincipal} min-h-14 text-lg`} disabled={enviando || rango === null}>
        {enviando ? t.form.reservando : t.form.reservar}
      </button>
    </form>
  );
}
