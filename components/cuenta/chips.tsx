"use client";

import type { ReactNode } from "react";

export type OpcionChip = { id: string; texto: string; /** Smaller second line (an amount). */ detalle?: string; deshabilitada?: boolean };

/**
 * pago-por-items S11: a row of big, wrapping chips (one tap target each, 48px high at least) to pick people or fractions.
 * It wraps instead of scrolling sideways and, with many names (a table of 10), scrolls vertically inside a bounded box so it
 * never pushes the rest of the screen away. Presentational: the parent owns what is selected.
 */
export function Chips({
  etiqueta,
  opciones,
  elegidas,
  alElegir,
  deshabilitado,
  extra,
}: {
  etiqueta: string;
  opciones: readonly OpcionChip[];
  elegidas: readonly string[];
  alElegir: (id: string) => void;
  deshabilitado?: boolean;
  /** A last chip-like control, e.g. "+ nombre". */
  extra?: ReactNode;
}) {
  return (
    <div role="group" aria-label={etiqueta} className="flex max-h-60 flex-wrap gap-2 overflow-y-auto overscroll-contain py-1">
      {opciones.map((o) => {
        const activa = elegidas.includes(o.id);
        return (
          <button
            key={o.id}
            type="button"
            aria-pressed={activa}
            disabled={deshabilitado || o.deshabilitada}
            onClick={() => alElegir(o.id)}
            className={`inline-flex min-h-12 min-w-12 flex-col items-center justify-center rounded-full border px-4 text-base font-semibold transition active:scale-[0.97] disabled:opacity-50 ${
              activa ? "border-on-seleccion bg-seleccion text-on-seleccion shadow-sm" : "border-rule bg-surface text-text"
            }`}
          >
            <span>{o.texto}</span>
            {o.detalle && <span className="cifras text-xs font-normal">{o.detalle}</span>}
          </button>
        );
      })}
      {extra}
    </div>
  );
}
