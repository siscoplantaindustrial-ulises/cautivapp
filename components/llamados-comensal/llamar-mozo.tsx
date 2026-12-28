"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { textosMesa } from "@/bars/la-cautiva/textos-mesa";
import { botonPrincipal, botonSecundario, campo } from "@/components/acceso/estilos";
import { HojaOpciones } from "@/components/comandas/hoja-opciones";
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

const t = textosMesa.llamar;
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

/**
 * llamar-mozo S2: temporary on-screen button; the physical device will replace it. `children` is the title of the table: the
 * button sits next to it and the reasons open in a sheet. The calls on their way stay on sight below.
 */
export function LlamarMozo({ qrId, token, children }: { qrId: string; token: string; children: ReactNode }) {
  const crear = useMutation(api.llamados.crear);
  const cancelar = useMutation(api.llamados.cancelar);
  const propios = useQuery(api.llamados.propios, { qrId, token });
  const [abierto, setAbierto] = useState(false);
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
      if (r.tipo === "creado") setAbierto(false);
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

  function abrir() {
    setAviso(null);
    setOtro(false);
    setAbierto(true);
  }

  return (
    <>
      {/* Always on sight, like «Pagar» at the bottom: a long bill scrolls under it. */}
      <header className="sticky top-0 z-20 -mx-4 flex items-center justify-between gap-3 bg-bg px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 max-[359px]:flex-wrap">
        <div className="flex min-w-0 flex-col gap-1">{children}</div>
        <button type="button" className={`${botonSecundario} shrink-0 px-4!`} aria-haspopup="dialog" onClick={abrir}>
          {t.boton}
        </button>
      </header>
      {!abierto && aviso !== null && (
        <p role="alert" className="text-sm font-semibold text-danger">
          {aviso}
        </p>
      )}
      <div role="status" className={pendientes.length === 0 ? "sr-only" : undefined}>
      {pendientes.length > 0 && (
      <ul className="flex flex-col">
        {pendientes.map((l) => (
          <li key={l._id} className="flex min-h-12 items-center justify-between gap-3 border-b border-rule last:border-0">
            <span className="min-w-0">
              <span className="font-semibold">{textoEstado(l.estado as EstadoLlamado)}</span>
              <span className="text-text-muted"> · {l.texto ?? MOTIVO_ROTULO[l.motivo]}</span>
            </span>
            {l.estado === "activo" && (
              <button type="button" className="min-h-11 shrink-0 px-2 font-semibold text-danger underline-offset-4 hover:underline disabled:opacity-50" disabled={quitando} onClick={() => void quitar(l._id)}>
                Cancelar
              </button>
            )}
          </li>
        ))}
      </ul>
      )}
      </div>
      {abierto && (
        <HojaOpciones etiqueta={t.boton} alCerrar={() => setAbierto(false)}>
          <div className="flex flex-col gap-4 p-2">
            <div className="flex items-center justify-between gap-3">
              <h2 className="cartel text-2xl">{t.boton}</h2>
              <button type="button" className="min-h-11 px-2 font-semibold text-text-muted hover:text-text" onClick={() => setAbierto(false)}>
                {t.cerrar}
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {MOTIVOS.map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`${botonSecundario} min-h-14 px-2!`}
                  aria-expanded={m === "otro" ? otro : undefined}
                  disabled={m !== "otro" && enviando}
                  onClick={() => (m === "otro" ? setOtro((o) => !o) : void llamar(m))}
                >
                  {MOTIVO_ROTULO[m]}
                </button>
              ))}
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
                  <input autoFocus className={campo} value={texto} maxLength={TEXTO_MAX * 2} onChange={(e) => setTexto(e.target.value)} aria-describedby="llamar-mozo-contador" />
                </label>
                <p id="llamar-mozo-contador" className={`text-sm ${v.restantes < 0 ? "text-danger" : "text-text-muted"}`}>
                  {v.usados}/{TEXTO_MAX}
                </p>
                <button type="submit" className={botonPrincipal} disabled={!v.valido || enviando}>
                  Avisar al mozo
                </button>
              </form>
            )}
            {aviso !== null && (
              <p role="status" className="font-semibold">
                {aviso}
              </p>
            )}
          </div>
        </HojaOpciones>
      )}
    </>
  );
}
