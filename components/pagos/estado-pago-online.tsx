"use client";

import { useState } from "react";
import { puedePagarEnElLocal, puedeReintentar, vistaPagoOnline, type PagoOnline } from "@/lib/pagos/estado";

const MENSAJE_ERROR = "No pudimos completar la operación. Probá de nuevo en un momento.";
const boton = "flex min-h-11 items-center rounded-md px-4 font-semibold disabled:opacity-50";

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
      <p role="status" className="rounded-md border border-primary px-3 py-2 font-semibold">
        Pago aprobado
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-rule bg-surface p-4">
      {vista.tipo === "preparando" && (
        <p role="status" className="font-semibold">
          Preparando el pago…
        </p>
      )}
      {vista.tipo === "pagar" && (
        <>
          <a href={vista.checkoutUrl} className={`${boton} self-start bg-primary text-on-primary`}>
            Pagar con Mercado Pago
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
        <p role="alert" className="rounded-md bg-danger px-3 py-2 font-semibold text-bg">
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
              className={`${boton} bg-primary text-on-primary`}
            >
              Intentar de nuevo
            </button>
          )}
          {puedePagarEnElLocal(vista) && (
            <button
              type="button"
              disabled={ocupado}
              onClick={() => void correr(onPagarEnElLocal)}
              className={`${boton} border border-rule`}
            >
              Pagar en el local
            </button>
          )}
        </div>
      )}
    </div>
  );
}
