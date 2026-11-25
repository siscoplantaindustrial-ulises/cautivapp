"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { textosMesa } from "@/bars/la-cautiva/textos-mesa";
import { api } from "@/convex/_generated/api";
import { RUTA_CARTA, RUTA_MESA, avisoDe, resolverSolicitud, vistaLanding } from "@/lib/mesa-comensal/acceso";
import { botonPrincipal, tarjeta } from "@/components/acceso/estilos";
import { dispositivoActual, useAcceso } from "./use-acceso";

const t = textosMesa;

/**
 * S4 S6 S18: landing of the table QR (`/m/<qrId>`). Scanning never requests entry by itself: the
 * diner taps one big button, so a stale tab or a link preview cannot flood the waiter with requests.
 */
export function EntradaMesa({ qrId }: { qrId: string }) {
  const router = useRouter();
  const { acceso, cargado, guardar, borrar } = useAcceso();
  const solicitar = useMutation(api.mesas.solicitar);
  const mesa = useQuery(api.mesas.porQr, { qrId });
  const propio = acceso !== null && acceso.qrId === qrId ? acceso : null;
  const estado = useQuery(api.mesas.estadoAcceso, propio ? { qrId, token: propio.token } : "skip");
  const vista = !cargado ? "cargando" : vistaLanding(mesa, propio, propio ? estado : undefined);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const aviso = avisoDe(propio ? estado : undefined);

  useEffect(() => {
    if (vista === "carta") router.replace(RUTA_CARTA);
    if (vista === "mesa") router.replace(RUTA_MESA);
  }, [vista, router]);

  async function pedir() {
    setEnviando(true);
    setError(null);
    borrar(); // a dead stored access is cleared when the diner asks again
    try {
      const r = resolverSolicitud(await solicitar({ qrId, dispositivo: dispositivoActual() }));
      if (r.tipo === "ok") guardar({ qrId, token: r.token });
      else setError(r.mensaje);
    } catch {
      setError(t.pedir.error);
    }
    setEnviando(false);
  }

  if (vista === "cargando" || vista === "carta" || vista === "mesa") {
    return <p className="text-text-muted">{t.cargando}</p>;
  }
  if (vista === "no_encontrada" || mesa == null) {
    return (
      <div className={`${tarjeta} flex flex-col items-start gap-4`}>
        <p className="cartel text-2xl">{t.noEncontrada.titulo}</p>
        <p className="font-serif text-lg text-text-muted italic">{t.noEncontrada.texto}</p>
        <Link href={RUTA_CARTA} className={botonPrincipal}>
          {t.noEncontrada.carta}
          <span aria-hidden="true">→</span>
        </Link>
      </div>
    );
  }
  if (vista === "esperando") {
    return (
      <div className={`${tarjeta} flex flex-col gap-4`} role="status">
        <h1 className="cartel text-4xl">{t.mesa(mesa.numero)}</h1>
        <p className="text-2xl font-semibold">{t.espera.titulo}</p>
        <p className="font-serif text-xl text-text-muted italic">{t.espera.aviso(mesa.numero)}</p>
      </div>
    );
  }
  const mensaje = error ?? (aviso !== null ? t.pedir.avisos[aviso] : null);
  return (
    <div className={`${tarjeta} flex flex-col gap-4`}>
      <h1 className="cartel text-4xl">{t.mesa(mesa.numero)}</h1>
      <p className="font-serif text-xl text-text-muted italic">{t.pedir.intro}</p>
      {mensaje !== null && (
        <p role="alert" className="text-lg font-semibold text-danger">
          {mensaje}
        </p>
      )}
      <button type="button" className={`${botonPrincipal} text-2xl`} onClick={pedir} disabled={enviando}>
        {enviando ? t.pedir.enviando : t.pedir.boton(mesa.numero)}
      </button>
    </div>
  );
}
