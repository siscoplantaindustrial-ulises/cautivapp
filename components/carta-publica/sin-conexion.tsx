"use client";

import type { TextosCartaPublica } from "@/bars/types";

/** S11: nothing could be loaded: a clear message and a retry. */
export function SinConexion({ t }: { t: TextosCartaPublica["sinConexion"] }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-lg border border-rule bg-surface p-4">
      <p className="cartel text-2xl">{t.titulo}</p>
      <p className="text-text-muted">{t.texto}</p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="min-h-11 rounded-md bg-primary px-4 font-semibold text-on-primary"
      >
        {t.reintentar}
      </button>
    </div>
  );
}

/** S11: the carta is on screen but the connection dropped, so it may be stale. */
export function AvisoDesactualizada({ texto }: { texto: string }) {
  return (
    <p role="status" className="rounded-md bg-danger px-3 py-2 text-sm font-medium text-bg">
      {texto}
    </p>
  );
}
