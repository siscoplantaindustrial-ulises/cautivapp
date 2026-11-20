"use client";

import { useId } from "react";

export type MedioPago = "al_retirar" | "online";

const OPCIONES: { v: MedioPago; texto: string }[] = [
  { v: "al_retirar", texto: "Pagar al retirar" },
  { v: "online", texto: "Pagar online con Mercado Pago" },
];

/** S3 S9: payment choice, offered only when online payment is available. */
export function EleccionPago({ valor, onCambio }: { valor: MedioPago; onCambio: (v: MedioPago) => void }) {
  const nombre = useId();
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="mb-1 text-xl font-bold">Forma de pago</legend>
      {OPCIONES.map((o) => (
        <label key={o.v} className="flex min-h-11 items-center gap-3 font-semibold">
          <input type="radio" name={nombre} value={o.v} checked={valor === o.v} onChange={() => onCambio(o.v)} />
          {o.texto}
        </label>
      ))}
    </fieldset>
  );
}
