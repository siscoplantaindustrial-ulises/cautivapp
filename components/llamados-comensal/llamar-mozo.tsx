"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { botonPeligro, botonSecundario, campo, insigniaAcento, tarjeta } from "@/components/acceso/estilos";
import {
  MOTIVOS,
  MOTIVO_ROTULO,
  TEXTO_MAX,
  llamadosVisibles,
  mensajeDeLlamado,
  resolverCrear,
  textoEstado,
  validarTextoOtro,
  type EstadoLlamado,
  type Motivo,
} from "@/lib/llamados-comensal/llamados";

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

/** llamar-mozo S2: temporary on-screen button; the physical device will replace it. */
export function LlamarMozo({ qrId, token }: { qrId: string; token: string }) {
  const crear = useMutation(api.llamados.crear);
  const cancelar = useMutation(api.llamados.cancelar);
  const propios = useQuery(api.llamados.propios, { qrId, token });
  const [otro, setOtro] = useState(false);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  // Characters as the person sees them (an emoji is 1), like the server; `validarTextoOtro` counts UTF-16 units.
  const base = validarTextoOtro(texto);
  const usados = [...base.texto].length;
  const v = { ...base, usados, restantes: TEXTO_MAX - usados, valido: base.texto !== "" && usados <= TEXTO_MAX };
  const [quitando, setQuitando] = useState(false);
  const ahora = useAhora();
  const pendientes = ahora === null ? [] : llamadosVisibles(propios ?? [], ahora);

  async function llamar(motivo: Motivo) {
    if (enviando) return;
    setEnviando(true);
    setAviso(null);
    try {
      const r = resolverCrear(
        await crear({ qrId, token, motivo, ...(motivo === "otro" ? { texto: v.texto } : {}) }),
      );
      if (r.tipo === "creado") setAviso(null);
      else setAviso(r.tipo === "espera" ? `${r.mensaje} (${r.segundos} s)` : r.mensaje);
      if (motivo === "otro" && r.tipo !== "espera") {
        setOtro(false);
        setTexto("");
      }
    } catch (e) {
      setAviso(mensajeDeLlamado(e));
    } finally {
      setEnviando(false);
    }
  }

  async function quitar(llamadoId: Id<"waiterCalls">) {
    if (quitando) return;
    setQuitando(true);
    setAviso(null);
    try {
      await cancelar({ qrId, token, llamadoId });
    } catch (e) {
      setAviso(mensajeDeLlamado(e));
    } finally {
      setQuitando(false);
    }
  }

  return (
    <section className={`${tarjeta} flex flex-col gap-4`} aria-labelledby="llamar-mozo-titulo">
      <h2 id="llamar-mozo-titulo" className="cartel text-2xl">
        Llamar al mozo
      </h2>
      <div className="grid grid-cols-2 gap-2">
        {MOTIVOS.map((m) =>
          m === "otro" ? (
            <button key={m} type="button" className={botonSecundario} aria-expanded={otro} onClick={() => setOtro((o) => !o)}>
              {MOTIVO_ROTULO[m]}
            </button>
          ) : (
            <button key={m} type="button" className={botonSecundario} disabled={enviando} onClick={() => void llamar(m)}>
              {MOTIVO_ROTULO[m]}
            </button>
          ),
        )}
      </div>
      {otro && (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (v.valido) void llamar("otro");
          }}
        >
          <label className="flex flex-col gap-1.5 text-sm font-semibold text-text-muted">
            ¿Qué necesitás?
            <input className={campo} value={texto} maxLength={TEXTO_MAX * 2} onChange={(e) => setTexto(e.target.value)} aria-describedby="llamar-mozo-contador" />
          </label>
          <p id="llamar-mozo-contador" className={`text-sm ${v.restantes < 0 ? "text-danger" : "text-text-muted"}`}>
            {v.usados}/{TEXTO_MAX}
          </p>
          <button type="submit" className={botonSecundario} disabled={!v.valido || enviando}>
            Avisar al mozo
          </button>
        </form>
      )}
      {aviso !== null && (
        <p role="status" className="text-sm text-text-muted">
          {aviso}
        </p>
      )}
      {pendientes.length > 0 && (
        <ul className="flex flex-col gap-2">
          {pendientes.map((l) => (
            <li key={l._id} className="flex items-center justify-between gap-3">
              <div className="flex flex-col gap-1">
                <span className="font-semibold">{l.texto ?? MOTIVO_ROTULO[l.motivo]}</span>
                <span className={insigniaAcento}>{textoEstado(l.estado as EstadoLlamado)}</span>
              </div>
              {l.estado === "activo" && (
                <button type="button" className={botonPeligro} disabled={quitando} onClick={() => void quitar(l._id)}>
                  Cancelar
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
