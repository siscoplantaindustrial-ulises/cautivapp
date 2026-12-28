"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { MensajesApi } from "@/bars";
import { botonSecundario } from "@/components/acceso/estilos";
import { mensajeDeError } from "@/lib/acceso/errores";
import { TEXTOS_COCINA_EXTRA as extra } from "./textos";

/** How long "Deshacer" stays on screen. */
export const DESHACER_MS = 8_000;
/** Only the last few: the kitchen taps fast and the bar must not cover the queue. */
const MAX = 3;

type Reciente = { id: number; texto: string; /** Null: it only informs (the undo failed). */ deshacer: (() => Promise<unknown>) | null };
export type Registrar = (texto: string, deshacer: () => Promise<unknown>) => void;

/**
 * What was just marked, each with its own "Deshacer" for a few seconds: it replaces the "are you sure?" question. It lives above
 * the queue because a finished comanda leaves it at once.
 */
export function useDeshacer(mensajes: MensajesApi) {
  const [recientes, setRecientes] = useState<Reciente[]>([]);
  const siguiente = useRef(0);
  const relojes = useRef(new Set<ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const vivos = relojes.current;
    return () => vivos.forEach(clearTimeout);
  }, []);

  const sumar = useCallback((texto: string, deshacer: Reciente["deshacer"]) => {
    const id = siguiente.current++;
    setRecientes((r) => [...r, { id, texto, deshacer }].slice(-MAX));
    const reloj = setTimeout(() => {
      relojes.current.delete(reloj);
      setRecientes((r) => r.filter((x) => x.id !== id));
    }, DESHACER_MS);
    relojes.current.add(reloj);
  }, []);

  async function deshacer(r: Reciente) {
    setRecientes((l) => l.filter((x) => x.id !== r.id));
    try {
      await r.deshacer?.();
    } catch (e) {
      sumar(mensajeDeError(e, mensajes), null);
    }
  }

  return { registrar: sumar as Registrar, recientes, deshacer };
}

export function BarraDeshacer({ recientes, alDeshacer }: { recientes: readonly Reciente[]; alDeshacer: (r: Reciente) => void }) {
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-4 z-40 flex flex-col items-center gap-2 px-4">
      {recientes.map((r) => (
        <div key={r.id} className="papel pointer-events-auto flex min-h-16 w-full max-w-xl items-center justify-between gap-4 px-4 py-2 shadow-lg">
          <span className={`min-w-0 font-semibold [overflow-wrap:anywhere] ${r.deshacer === null ? "text-danger" : ""}`}>{r.texto}</span>
          {r.deshacer !== null && (
            <button type="button" className={`${botonSecundario} min-h-14 shrink-0 text-lg`} onClick={() => alDeshacer(r)}>
              {extra.deshacer.boton}
              <span className="sr-only">: {r.texto}</span>
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
