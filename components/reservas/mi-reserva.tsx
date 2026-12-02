"use client";

import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { useState } from "react";
import type { BarCopy } from "@/bars";
import { botonPeligro, botonPrincipal, botonSecundario, insigniaAcento, tarjeta } from "@/components/acceso/estilos";
import { Grabado } from "@/components/ornamentos/grabado";
import { api } from "@/convex/_generated/api";
import { etiquetaEstado, mensajeDeReserva, rotuloFecha } from "@/lib/reservas/reservar";
import { AvisarReserva } from "./avisar-reserva";
import { EnlaceReserva } from "./enlace-reserva";

type Textos = BarCopy["reservas"];

/** S4: la reserva de quien tiene el enlace; cancelar con confirmación mientras `cancelable`. Un token desconocido no revela nada. */
export function MiReserva({ token, nueva, t }: { token: string; nueva: boolean; t: Textos }) {
  const r = useQuery(api.reservas.porToken, { token });
  const cancelar = useMutation(api.reservas.cancelar);
  const [confirmando, setConfirmando] = useState(false);
  const [cancelando, setCancelando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (r === undefined) {
    return (
      <p role="status" className="text-text-muted">
        {t.detalle.cargando}
      </p>
    );
  }
  if (r === null) {
    return (
      <div className={`${tarjeta} relative flex flex-col items-start gap-4 overflow-hidden pb-20`}>
        <Grabado variante="rancho" className="absolute inset-x-0 bottom-0 opacity-25" />
        <h1 className="cartel relative text-3xl">{t.noEncontrada.titulo}</h1>
        <p className="relative font-serif text-lg text-text-muted italic">{t.noEncontrada.texto}</p>
        <Link href="/reservar" className={`${botonPrincipal} relative min-h-14`}>
          {t.noEncontrada.accion}
          <span aria-hidden="true">→</span>
        </Link>
      </div>
    );
  }

  async function confirmarCancelacion() {
    setCancelando(true);
    setError(null);
    try {
      await cancelar({ token });
      setConfirmando(false);
    } catch (err) {
      setError(mensajeDeReserva(err, t.errorGenerico));
    } finally {
      setCancelando(false);
    }
  }

  const filas: Array<[string, string]> = [
    [t.detalle.fecha, rotuloFecha(r.fecha)],
    [t.detalle.hora, r.hora],
    [t.detalle.personas, String(r.personas)],
    [t.detalle.nombre, r.nombre],
    ...(r.observaciones !== null ? ([[t.detalle.observaciones, r.observaciones]] as Array<[string, string]>) : []),
  ];

  return (
    <div className="flex flex-col gap-5">
      {nueva && r.estado === "confirmada" && (
        <div role="status" className="papel border-primary px-4 py-3">
          <p className="cartel text-2xl text-primary">{t.hecho.titulo}</p>
          <p className="font-semibold">{t.hecho.texto}</p>
        </div>
      )}
      <h1 className="cartel text-4xl">{t.detalle.titulo}</h1>

      <div className={`${tarjeta} flex flex-col gap-3`}>
        <p className="flex items-center justify-between gap-3">
          <span className="rotulo">{t.detalle.estado}</span>
          <span className={insigniaAcento}>{etiquetaEstado(r.estado)}</span>
        </p>
        <dl className="flex flex-col gap-2">
          {filas.map(([k, v]) => (
            <div key={k} className="flex flex-col border-t border-dashed border-ornament/70 pt-2">
              <dt className="rotulo">{k}</dt>
              <dd className="text-lg font-semibold break-words">{v}</dd>
            </div>
          ))}
        </dl>
      </div>

      <EnlaceReserva token={token} t={t.detalle} compacto={!nueva} />

      {r.estado === "confirmada" && <AvisarReserva token={token} t={t} />}

      {error !== null && (
        <p role="alert" className="rounded-xl bg-danger px-3 py-2 font-semibold text-bg">
          {error}
        </p>
      )}

      {r.estado === "cancelada" && (
        <p role="status" className="font-semibold">
          {t.detalle.cancelada}
        </p>
      )}

      {r.cancelable ? (
        confirmando ? (
          <div role="alertdialog" aria-labelledby="cancelar-titulo" className={`${tarjeta} flex flex-col gap-3`}>
            <p id="cancelar-titulo" className="cartel text-2xl">
              {t.detalle.confirmarTitulo}
            </p>
            <p>{t.detalle.confirmarTexto}</p>
            <button type="button" className={`${botonPeligro} min-h-14`} disabled={cancelando} onClick={confirmarCancelacion}>
              {cancelando ? t.detalle.cancelando : t.detalle.confirmarSi}
            </button>
            <button type="button" className={`${botonSecundario} min-h-14`} disabled={cancelando} onClick={() => setConfirmando(false)}>
              {t.detalle.confirmarNo}
            </button>
          </div>
        ) : (
          <button type="button" className={`${botonPeligro} min-h-14`} onClick={() => setConfirmando(true)}>
            {t.detalle.cancelar}
          </button>
        )
      ) : (
        (r.estado === "confirmada" || r.estado === "pendiente") && <p className="text-text-muted">{t.detalle.noCancelable}</p>
      )}

      <Link href="/reservar" className={`${botonSecundario} min-h-14`}>
        {t.detalle.nuevaReserva}
      </Link>
    </div>
  );
}
