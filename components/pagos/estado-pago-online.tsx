"use client";

import { useState } from "react";
import { puedePagarEnElLocal, puedeReintentar, vistaPagoOnline, type PagoOnline } from "@/lib/pagos/estado";

const MENSAJE_ERROR = "No pudimos completar la operación. Probá de nuevo en un momento.";
const boton = "min-h-12 gap-2 rounded-xl px-5 font-sans font-semibold shadow-md transition active:scale-[0.97] disabled:opacity-50 disabled:active:scale-100 inline-flex items-center justify-center";

/** S3 S5 S8: status of an online order waiting for payment. Driven only by the reactive query (R2). */
export function EstadoPagoOnline({
  pagoOnline,
  onReintentar,
  onPagarEnElLocal,
  mensajeError = () => MENSAJE_ERROR,
}: {
  pagoOnline: PagoOnline;
  onReintentar: () => Promise<unknown>;
  onPagarEnElLocal: () => Promise<unknown>;
  mensajeError?: (e: unknown) => string;
}) {
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const vista = vistaPagoOnline(pagoOnline);

  async function correr(accion: () => Promise<unknown>) {
    setOcupado(true);
    setError(null);
    try {
      await accion();
    } catch (err) {
      setError(mensajeError(err));
    } finally {
      setOcupado(false);
    }
  }

  if (vista.tipo === "aprobado") {
    return (
      <p role="status" className="papel border-primary px-4 py-3 font-semibold text-primary">
        Pago aprobado
      </p>
    );
  }

  return (
    <div className="papel flex flex-col gap-3 p-4">
      {vista.tipo === "preparando" && (
        <p role="status" className="font-semibold">
          Preparando el pago…
        </p>
      )}
      {vista.tipo === "pagar" && (
        <>
          <a href={vista.checkoutUrl} className={`${boton} self-start bg-accion text-on-accion`}>
            Pagar con Mercado Pago
            <span aria-hidden="true">→</span>
          </a>
          <p role="status" className="text-sm text-text-muted">
            Procesando el pago… Si ya pagaste, estamos esperando la confirmación de Mercado Pago.
          </p>
        </>
      )}
      {vista.tipo === "procesando" && (
        <p role="status" className="font-semibold">
          Procesando el pago…
        </p>
      )}
      {vista.tipo === "no_aprobado" && (
        <p role="status" className="font-semibold">
          El pago no se aprobó.
        </p>
      )}
      {vista.tipo === "mp_no_responde" && (
        <p role="status" className="font-semibold">
          Mercado Pago no responde en este momento.
        </p>
      )}
      {error !== null && (
        <p role="alert" className="rounded-xl bg-danger px-3 py-2 font-semibold text-bg">
          {error}
        </p>
      )}
      {(puedeReintentar(vista) || puedePagarEnElLocal(vista)) && (
        <div className="flex flex-wrap gap-3">
          {puedeReintentar(vista) && (
            <button
              type="button"
              disabled={ocupado}
              onClick={() => void correr(onReintentar)}
              className={`${boton} bg-accion text-on-accion`}
            >
              Intentar de nuevo
            </button>
          )}
          {puedePagarEnElLocal(vista) && (
            <button
              type="button"
              disabled={ocupado}
              onClick={() => void correr(onPagarEnElLocal)}
              className={`${boton} border border-rule bg-surface text-text`}
            >
              Pagar en el local
            </button>
          )}
        </div>
      )}
    </div>
  );
}
