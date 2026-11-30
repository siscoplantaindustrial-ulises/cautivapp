"use client";

import { useMutation, useQuery } from "convex/react";
import { useEffect, useState } from "react";
import type { BarCopy } from "@/bars";
import { botonPrincipal, botonSecundario, tarjeta } from "@/components/acceso/estilos";
import { CLAVE, leerDispositivo } from "@/components/avisos/preferencias-avisos";
import { api } from "@/convex/_generated/api";
import { claveServidor, datosSuscripcion, type Soporte } from "@/lib/avisos/push";
import { estadoAviso } from "@/lib/reservas/avisos";
import { mensajeDeReserva } from "@/lib/reservas/reservar";

type Textos = BarCopy["reservas"];

/**
 * S9: "Avisarme el día de la reserva". Push sin cuenta: la suscripción del navegador queda atada a esta
 * reserva por su token. Solo se ofrece si el dispositivo admite push (el service worker se registra solo
 * en producción) y si el recordatorio de las 12:00 todavía puede salir.
 */
export function AvisarReserva({ token, t }: { token: string; t: Textos }) {
  const estado = useQuery(api.reservasAvisos.estado, { token });
  const suscribir = useMutation(api.reservasAvisos.suscribir);
  const desuscribir = useMutation(api.reservasAvisos.desuscribir);
  const [soporte, setSoporte] = useState<Soporte | null>(null);
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    void leerDispositivo().then((d) => vigente && setSoporte(d.soporte));
    return () => {
      vigente = false;
    };
  }, []);

  const vista = estadoAviso({
    soporte,
    activo: estado === undefined ? null : estado.activo,
    recordatorioEn: estado === undefined ? null : estado.recordatorioEn,
  });
  if (vista === "oculto") return null;
  const a = t.avisos;

  async function activar() {
    if ((await Notification.requestPermission()) !== "granted") {
      setSoporte((await leerDispositivo()).soporte);
      throw new Error(a.permisoNegado);
    }
    const registro = await navigator.serviceWorker.ready;
    const suscripcion = await registro.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: claveServidor(CLAVE ?? "") as BufferSource,
    });
    const datos = datosSuscripcion(suscripcion.toJSON());
    if (datos === null) throw new Error(a.suscripcionIncompleta);
    await suscribir({ token, ...datos });
  }

  async function correr(accion: () => Promise<unknown>) {
    setTrabajando(true);
    setError(null);
    try {
      await accion();
    } catch (err) {
      setError(err instanceof Error && !("data" in err) ? err.message : mensajeDeReserva(err, t.errorGenerico));
    } finally {
      setTrabajando(false);
    }
  }

  return (
    <section className={`${tarjeta} flex flex-col gap-3`} aria-labelledby="aviso-reserva-titulo">
      <h2 id="aviso-reserva-titulo" className="cartel text-2xl">
        {a.titulo}
      </h2>
      {vista === "bloqueado" ? (
        <p>{a.bloqueado}</p>
      ) : vista === "activo" ? (
        <>
          <p role="status" className="font-semibold">
            {a.activo}
          </p>
          <button type="button" className={`${botonSecundario} min-h-14`} disabled={trabajando} onClick={() => correr(() => desuscribir({ token }))}>
            {trabajando ? a.desactivando : a.desactivar}
          </button>
        </>
      ) : (
        <>
          <p className="text-text-muted">{a.ayuda}</p>
          <button type="button" className={`${botonPrincipal} min-h-14`} disabled={trabajando} onClick={() => correr(activar)}>
            {trabajando ? a.activando : a.activar}
          </button>
        </>
      )}
      {error !== null && (
        <p role="alert" className="rounded-xl bg-danger px-3 py-2 font-semibold text-bg">
          {error}
        </p>
      )}
    </section>
  );
}
