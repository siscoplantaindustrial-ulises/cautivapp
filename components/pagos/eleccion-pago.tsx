"use client";

import { useId, type ReactNode } from "react";

export type MedioPago = "al_retirar" | "online";

const trazo = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** Decorative line icons: a shop front (pay at pickup) and a card (pay online). */
const OPCIONES: { v: MedioPago; texto: string; icono: ReactNode }[] = [
  {
    v: "al_retirar",
    texto: "Pagar al retirar",
    icono: (
      <svg viewBox="0 0 24 24" className="size-7" aria-hidden="true" focusable="false" {...trazo}>
        <path d="M4 9l1.5-5h13L20 9M4 9v11h16V9M4 9c0 2 3.3 2 4 0 .7 2 3.3 2 4 0 .7 2 3.3 2 4 0 .7 2 4 2 4 0M10 20v-5h4v5" />
      </svg>
    ),
  },
  {
    v: "online",
    texto: "Pagar online con Mercado Pago",
    icono: (
      <svg viewBox="0 0 24 24" className="size-7" aria-hidden="true" focusable="false" {...trazo}>
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="M3 10h18M7 15h4" />
      </svg>
    ),
  },
];

/** S3 S9: payment choice as cards with an icon, offered only when online payment is available. */
export function EleccionPago({ valor, onCambio }: { valor: MedioPago; onCambio: (v: MedioPago) => void }) {
  const nombre = useId();
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="cartel mb-1 text-2xl">Forma de pago</legend>
      {OPCIONES.map((o) => (
        <label
          key={o.v}
          className="papel flex min-h-14 items-center gap-3 rounded-2xl px-4 font-sans font-semibold transition has-[:checked]:border-primary has-[:checked]:ring-2 has-[:checked]:ring-primary/25"
        >
          <span className="text-ornament">{o.icono}</span>
          <span className="flex-1">{o.texto}</span>
          <input className="size-5 accent-primary" type="radio" name={nombre} value={o.v} checked={valor === o.v} onChange={() => onCambio(o.v)} />
        </label>
      ))}
    </fieldset>
  );
}
