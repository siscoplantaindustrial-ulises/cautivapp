"use client";

import type { TextosCartaPublica } from "@/bars/types";
import { botonPrincipal } from "@/components/pagina-aviso";

/** S11: nothing could be loaded: a clear message and a retry. */
export function SinConexion({ t }: { t: TextosCartaPublica["sinConexion"] }) {
  return (
    <div role="alert" className="papel flex flex-col items-start gap-3 p-5">
      <p className="cartel text-2xl">{t.titulo}</p>
      <p className="font-serif text-lg text-text-muted italic">{t.texto}</p>
      <button type="button" onClick={() => window.location.reload()} className={botonPrincipal}>
        {t.reintentar}
      </button>
    </div>
  );
}

/** S11: the carta is on screen but the connection dropped, so it may be stale. */
export function AvisoDesactualizada({ texto }: { texto: string }) {
  return (
    <p role="status" className="rounded-xl bg-accent px-3 py-2 text-sm font-semibold text-on-accent">
      {texto}
    </p>
  );
}
