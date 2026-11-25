"use client";

import { useMutation, useQuery } from "convex/react";
import { useEffect, useRef, useState } from "react";
import type { BarCopy } from "@/bars";
import { useAcceso } from "@/components/acceso/contexto";
import { botonPrincipal, botonSecundario, insignia, insigniaAcento, tarjeta } from "@/components/acceso/estilos";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { Vacio } from "@/components/vacio";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { rellenar } from "@/lib/acceso/personal";
import { useAlmacenado } from "@/lib/cocina/almacen";
import { beep, crearContextoAudio } from "@/lib/cocina/sonido";
import { accionDe, enOrden, esTransicionInvalida, llamadosNuevos, motivoTexto, tiempoDesde } from "@/lib/llamados/llamados";

const CLAVE_SONIDO = "llamados.sonido";
const CADA_15S = 15_000;

/** Hora actual; `null` hasta montar (leer el reloj en el render rompe el prerender). */
function useAhora(): number | null {
  const [ahora, setAhora] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setAhora(Date.now());
    const primero = setTimeout(tick, 0);
    const id = setInterval(tick, CADA_15S);
    return () => {
      clearTimeout(primero);
      clearInterval(id);
    };
  }, []);
  return ahora;
}

/** `/mozo/llamados` (llamar-mozo S8): solo para quien tiene `calls.attend`. */
export function PantallaLlamados({ copy }: { copy: BarCopy }) {
  const permitido = useAcceso()?.permisos.includes("calls.attend") ?? false;
  if (!permitido) return null;
  return <Listado copy={copy} />;
}

function Listado({ copy }: { copy: BarCopy }) {
  const t = copy.llamados;
  const llamados = useQuery(api.llamados.activos, {});
  const voy = useMutation(api.llamados.voy);
  const atendido = useMutation(api.llamados.atendido);
  const accion = useAccion(copy.erroresApi);
  const ahora = useAhora();
  const [sonidoGuardado, guardarSonido] = useAlmacenado(CLAVE_SONIDO);
  const sonidoActivo = sonidoGuardado === "1";
  const audio = useRef<AudioContext | null>(null);
  const [anuncio, setAnuncio] = useState("");
  const [yaVa, setYaVa] = useState(false);

  // La primera lectura es la línea de base; solo los activos posteriores avisan.
  const visto = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (llamados === undefined) {
      visto.current = null;
      return;
    }
    const nuevos = llamadosNuevos(visto.current, llamados);
    visto.current = new Set(llamados.map((c) => c._id as string));
    if (nuevos.length === 0) return;
    // Evento externo (datos en vivo): se anuncia en pantalla y, si está activo, suena.
    setAnuncio((a) => (a === t.nuevo ? `${t.nuevo} ` : t.nuevo));
    if (sonidoActivo && audio.current) beep(audio.current);
  }, [llamados, sonidoActivo, t.nuevo]);

  function alternarSonido() {
    if (sonidoActivo) {
      guardarSonido("0");
      return;
    }
    audio.current ??= crearContextoAudio();
    if (audio.current) beep(audio.current);
    guardarSonido("1");
  }

  // Sonido recordado de una visita anterior: el navegador exige un gesto para audio.
  useEffect(() => {
    if (!sonidoActivo) return;
    const habilitar = () => {
      audio.current ??= crearContextoAudio();
      void audio.current?.resume();
    };
    window.addEventListener("pointerdown", habilitar, { once: true });
    return () => window.removeEventListener("pointerdown", habilitar);
  }, [sonidoActivo]);

  async function irAtender(id: Id<"waiterCalls">) {
    setYaVa(false);
    await accion.correr(async () => {
      try {
        await voy({ llamadoId: id });
      } catch (e) {
        // Otro mozo llegó antes: se avisa y la lista (en vivo) ya lo muestra en camino.
        if (esTransicionInvalida(e)) {
          setYaVa(true);
          return;
        }
        throw e;
      }
    }, "");
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          aria-pressed={sonidoActivo}
          className={`${sonidoActivo ? botonSecundario : botonPrincipal} rounded-full px-6`}
          onClick={alternarSonido}
        >
          {sonidoActivo ? t.sonido.silenciar : t.sonido.activar}
        </button>
      </div>
      <p aria-live="polite" role="status" className="sr-only">
        {anuncio}
      </p>
      <Avisos error={accion.error} hecho={accion.hecho} />
      {yaVa && (
        <p role="alert" className="font-semibold text-danger">
          {t.yaVa}
        </p>
      )}
      {llamados === undefined ? (
        <p role="status" className="text-text-muted">
          {t.cargando}
        </p>
      ) : llamados.length === 0 ? (
        <Vacio {...t.vacio} />
      ) : (
        <ul className="flex flex-col gap-3">
          {enOrden(llamados).map((c) => {
            const siguiente = accionDe(c.estado);
            return (
              <li key={c._id} className={`${tarjeta} flex flex-col gap-3 ${c.estado === "activo" ? "border-2 border-accent" : ""}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="cartel text-2xl">{rellenar(t.mesa, { n: c.mesaNumero })}</h2>
                  <span className={c.estado === "activo" ? `${insigniaAcento} animate-pulse` : insignia}>
                    {t.estados[c.estado === "activo" ? "activo" : "en_camino"]}
                  </span>
                </div>
                <p className="font-semibold">{motivoTexto(c.motivo, c.texto)}</p>
                <p className="text-sm text-text-muted">
                  {ahora !== null && tiempoDesde(c.creadoEn, ahora)}
                  {c.estado === "en_camino" && c.enCaminoPor && ` · ${rellenar(t.enCaminoPor, { quien: c.enCaminoPor })}`}
                </p>
                {siguiente === "voy" && (
                  <button type="button" className={`${botonPrincipal} min-h-14 text-lg`} disabled={accion.pendiente} onClick={() => irAtender(c._id)}>
                    {t.voy}
                  </button>
                )}
                {siguiente === "atendido" && (
                  <button
                    type="button"
                    className={`${botonPrincipal} min-h-14 text-lg`}
                    disabled={accion.pendiente}
                    onClick={() => accion.correr(() => atendido({ llamadoId: c._id }), t.hechoAtendido)}
                  >
                    {t.atendido}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
