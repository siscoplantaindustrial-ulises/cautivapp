"use client";

import { useEffect, useRef } from "react";
import { TEXTOS_COBRO_MESA } from "@/bars/la-cautiva/textos-cobro-mesa";
import { botonPrincipal, botonSecundario } from "@/components/acceso/estilos";
import { formatearPesos } from "@/lib/carta/dinero";

const t = TEXTOS_COBRO_MESA.cobrar;
export type MedioManual = "efectivo" | "tarjeta" | "transferencia";
export const MEDIOS_MANUALES = ["efectivo", "tarjeta", "transferencia"] as const satisfies readonly MedioManual[];

/** The usual charge in two taps: the whole bill, with one medio, and a confirmation. Everything else is behind "otras opciones". */
export function CobroRapido({
  monto,
  elegido,
  pendiente,
  alElegir,
  alConfirmar,
  alVolver,
  alVerOpciones,
}: {
  monto: number;
  /** The medio tapped, waiting for its confirmation. */
  elegido: MedioManual | null;
  pendiente: boolean;
  alElegir: (m: MedioManual) => void;
  alConfirmar: () => void;
  alVolver: () => void;
  alVerOpciones: () => void;
}) {
  const total = formatearPesos(monto);
  // The tapped button is gone: the focus goes to the question, not to the button that charges (a repeated Enter would charge).
  const pregunta = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (elegido !== null) pregunta.current?.focus();
  }, [elegido]);

  if (elegido !== null) {
    return (
      <div role="group" aria-label={t.rapido.pregunta(total, elegido)} className="flex flex-col gap-3">
        <p ref={pregunta} tabIndex={-1} className="text-lg font-semibold outline-none">
          {t.rapido.pregunta(total, elegido)}
        </p>
        <button type="button" className={`${botonPrincipal} min-h-14 w-full text-lg`} disabled={pendiente} onClick={alConfirmar}>
          {pendiente ? t.cobrando : t.rapido.si}
        </button>
        <button type="button" className={`${botonSecundario} min-h-12 w-full`} disabled={pendiente} onClick={alVolver}>
          {t.rapido.volver}
        </button>
      </div>
    );
  }
  return (
    <div role="group" aria-label={t.rapido.titulo} className="flex flex-col gap-3">
      <p className="font-semibold">{t.rapido.titulo}</p>
      {MEDIOS_MANUALES.map((m) => (
        <button key={m} type="button" className={`${botonPrincipal} min-h-14 w-full justify-between! text-lg`} onClick={() => alElegir(m)}>
          {t[m]}
          <span className="cifras whitespace-nowrap">{total}</span>
        </button>
      ))}
      <button type="button" className={`${botonSecundario} min-h-12 w-full`} onClick={alVerOpciones}>
        {t.rapido.opciones}
      </button>
    </div>
  );
}
