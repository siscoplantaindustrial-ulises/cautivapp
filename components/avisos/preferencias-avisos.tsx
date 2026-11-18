"use client";

import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { useCallback, useEffect, useState } from "react";
import type { MensajesApi } from "@/bars";
import type { TextosAvisos } from "@/bars/types";
import { useAcceso } from "@/components/acceso/contexto";
import { botonPrincipal, botonSecundario, tarjeta } from "@/components/acceso/estilos";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { api } from "@/convex/_generated/api";
import { claveServidor, datosSuscripcion, estadoSoporte, type Soporte } from "@/lib/avisos/push";

type Dispositivo = { soporte: Soporte; suscrito: boolean };

/** Suscripción push de este dispositivo y preferencias por canal (S2, S5, S6). Solo para personal activo. */
export function PreferenciasAvisos({ copy, erroresApi }: { copy: TextosAvisos; erroresApi: MensajesApi }) {
  if (useAcceso() === null) return null;
  return <Tarjeta copy={copy} erroresApi={erroresApi} />;
}

const CLAVE = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

/** Lee el navegador; solo se llama después del montaje, nunca durante el render. */
async function leerDispositivo(): Promise<Dispositivo> {
  const registro =
    "serviceWorker" in navigator ? ((await navigator.serviceWorker.getRegistration()) ?? null) : null;
  const soporte = estadoSoporte({
    serviceWorker: registro !== null,
    pushManager: "PushManager" in window,
    notification: "Notification" in window,
    clave: CLAVE,
    permiso: "Notification" in window ? Notification.permission : undefined,
  });
  const suscripcion = soporte === "disponible" ? await registro?.pushManager.getSubscription() : null;
  return { soporte, suscrito: Boolean(suscripcion) };
}

function Tarjeta({ copy, erroresApi }: { copy: TextosAvisos; erroresApi: MensajesApi }) {
  const [dispositivo, setDispositivo] = useState<Dispositivo | null>(null);
  const preferencias = useQuery(api.avisos.preferencias);
  const suscribir = useMutation(api.avisos.suscribirPush);
  const desuscribir = useMutation(api.avisos.desuscribirPush);
  const guardar = useMutation(api.avisos.guardarPreferencias);
  const accion = useAccion(erroresApi);

  const actualizar = useCallback(async () => setDispositivo(await leerDispositivo()), []);
  useEffect(() => {
    let vigente = true;
    void leerDispositivo().then((d) => vigente && setDispositivo(d));
    return () => {
      vigente = false;
    };
  }, []);

  const activar = async () => {
    if ((await Notification.requestPermission()) !== "granted") {
      await actualizar();
      throw new ConvexError({ message: copy.permisoNegado });
    }
    const registro = await navigator.serviceWorker.ready;
    const suscripcion = await registro.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: claveServidor(CLAVE ?? "") as BufferSource,
    });
    const datos = datosSuscripcion(suscripcion.toJSON());
    if (datos === null) {
      await suscripcion.unsubscribe();
      throw new ConvexError({ message: copy.suscripcionIncompleta });
    }
    await suscribir(datos);
    await actualizar();
  };

  const desactivar = async () => {
    const registro = await navigator.serviceWorker.ready;
    const suscripcion = await registro.pushManager.getSubscription();
    if (suscripcion) {
      await desuscribir({ endpoint: suscripcion.endpoint });
      await suscripcion.unsubscribe();
    }
    await actualizar();
  };

  const cambiar = (canal: "push" | "email", valor: boolean) => {
    if (!preferencias) return;
    void accion.correr(() => guardar({ ...preferencias, [canal]: valor }), copy.preferencias.guardado);
  };

  return (
    <section className={`${tarjeta} flex flex-col gap-3`}>
      <h2 className="text-xl font-bold">{copy.titulo}</h2>
      {dispositivo === null ? (
        <p role="status" className="text-text-muted">
          {copy.cargando}
        </p>
      ) : dispositivo.soporte === "disponible" ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="flex-1">{dispositivo.suscrito ? copy.dispositivo.activo : copy.dispositivo.inactivo}</p>
          <button
            type="button"
            className={dispositivo.suscrito ? botonSecundario : botonPrincipal}
            disabled={accion.pendiente}
            onClick={() =>
              accion.correr(
                dispositivo.suscrito ? desactivar : activar,
                dispositivo.suscrito ? copy.desactivado : copy.activado,
              )
            }
          >
            {dispositivo.suscrito ? copy.desactivar : copy.activar}
          </button>
        </div>
      ) : (
        <p className="text-text-muted">{copy.soporte[dispositivo.soporte]}</p>
      )}
      <fieldset className="flex flex-col gap-2 border-t border-rule pt-3">
        <legend className="font-semibold">{copy.preferencias.titulo}</legend>
        {(["push", "email"] as const).map((canal) => (
          <label key={canal} className="flex min-h-12 items-center gap-3">
            <input
              type="checkbox"
              className="size-5"
              checked={preferencias?.[canal] ?? false}
              disabled={!preferencias || accion.pendiente}
              onChange={(e) => cambiar(canal, e.target.checked)}
            />
            {copy.preferencias[canal]}
          </label>
        ))}
      </fieldset>
      <Avisos error={accion.error} hecho={accion.hecho} />
    </section>
  );
}
