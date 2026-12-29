"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { textosMesa } from "@/bars/la-cautiva/textos-mesa";
import { api } from "@/convex/_generated/api";
import { RUTA_CARTA, RUTA_MESA, resolverSolicitud, vistaLanding } from "@/lib/mesa-comensal/acceso";
import { botonPrincipal, campo, etiqueta, tarjeta } from "@/components/acceso/estilos";
import { dispositivoActual, useAcceso } from "./use-acceso";

const t = textosMesa;

/**
 * S4 S6 S18: landing of the table QR (`/m/<qrId>`). Scanning enters the table straight away (a free one is
 * opened by entering), with nothing to tap and nobody to wait for. A table with consumption asks a new
 * device for its key (R15). A button only shows up when entering failed.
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
  const [pideClave, setPideClave] = useState(false);
  const [clave, setClave] = useState("");
  const [enviando, setEnviando] = useState(false);
  const intentado = useRef(false);

  const entrar = useCallback(async (escrita?: string) => {
    let mensaje: string = t.entrar.error;
    try {
      const r = resolverSolicitud(await solicitar({ qrId, dispositivo: dispositivoActual(), ...(escrita ? { clave: escrita } : {}) }));
      if (r.tipo === "ok") guardar({ qrId, token: r.token });
      else {
        mensaje = r.mensaje;
        setPideClave(r.tipo === "clave");
      }
    } catch {
      /* the generic message */
    }
    // After a good entry this screen leaves for /mesa; the message is only seen if the phone could not keep the access.
    setError(mensaje);
  }, [solicitar, qrId, guardar]);

  useEffect(() => {
    if (vista === "mesa") router.replace(RUTA_MESA);
    if (vista === "entrar" && !intentado.current) {
      intentado.current = true; // once per visit: a failure waits for the diner's tap
      borrar(); // what was left of an earlier seating
      void entrar();
    }
  }, [vista, router, borrar, entrar]);

  if (vista === "cargando" || vista === "mesa") {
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
  if (error === null) {
    return (
      <p role="status" className="cartel text-2xl">
        {t.entrar.entrando(mesa.numero)}
      </p>
    );
  }
  return (
    <div className={`${tarjeta} flex flex-col gap-4`}>
      <h1 className="cartel text-4xl">{t.mesa(mesa.numero)}</h1>
      {pideClave ? (
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (enviando || clave.trim() === "") return;
            setEnviando(true);
            void entrar(clave).finally(() => setEnviando(false));
          }}
        >
          <p role="alert" className="text-lg font-semibold">
            {error}
          </p>
          <label className={etiqueta}>
            {t.entrar.clave}
            <input
              className={`${campo} text-center font-mono text-3xl tracking-[0.3em] uppercase`}
              value={clave}
              maxLength={10}
              autoCapitalize="characters"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              onChange={(e) => setClave(e.target.value)}
            />
            <span className="font-normal">{t.entrar.claveAyuda}</span>
          </label>
          <button type="submit" className={`${botonPrincipal} text-2xl`} disabled={enviando || clave.trim() === ""}>
            {t.entrar.claveEntrar}
          </button>
          <Link href={RUTA_CARTA} className="self-start underline underline-offset-4">
            {t.noEncontrada.carta}
          </Link>
        </form>
      ) : (
        <>
          <p role="alert" className="text-lg font-semibold text-danger">
            {error}
          </p>
          <button
            type="button"
            className={`${botonPrincipal} text-2xl`}
            onClick={() => {
              setError(null);
              void entrar();
            }}
          >
            {t.entrar.reintentar}
          </button>
        </>
      )}
    </div>
  );
}
