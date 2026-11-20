"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { formatearPesos } from "@/lib/carta/dinero";
import { RUTA_TAKEAWAY } from "@/lib/takeaway/rutas";
import { demorado, etiquetaEstado, retiroEtiqueta } from "@/lib/takeaway/seguimiento";
import { EstadoPagoOnline } from "@/components/pagos/estado-pago-online";
import { mensajeDeError } from "./checkout";

/** L11: the clock lives in state, read after mount and refreshed; never during render. */
function useAhora(): number | null {
  const [ahora, setAhora] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setAhora(Date.now());
    tick();
    const id = window.setInterval(tick, 30_000);
    return () => window.clearInterval(id);
  }, []);
  return ahora;
}

/** S6: live tracking of one order by its token. */
export function Seguimiento({ token, zona }: { token: string; zona: string }) {
  const s = useQuery(api.takeaway.seguimiento, { token });
  const cancelar = useMutation(api.takeaway.cancelarPorCliente);
  const pagarOnline = useMutation(api.takeaway.pagarOnline);
  const pagarEnElLocal = useMutation(api.takeaway.pagarEnElLocal);
  const ahora = useAhora();
  const [error, setError] = useState<string | null>(null);
  const [cancelando, setCancelando] = useState(false);

  if (s === undefined) return <p className="text-text-muted">Cargando tu pedido…</p>;
  if (s === null) {
    return (
      <div className="flex flex-col items-start gap-4 rounded-lg border border-rule bg-surface p-5">
        <p className="cartel text-2xl">Pedido no encontrado</p>
        <p className="text-text-muted">Revisá que el enlace esté completo.</p>
        <Link href={RUTA_TAKEAWAY} className="flex min-h-11 items-center rounded-md bg-primary px-4 font-semibold text-on-primary">
          Ver la carta
        </Link>
      </div>
    );
  }

  const po = s.pagoOnline;
  const esperaPago = s.pago === "online" && po !== null && !po.aprobado && s.estado !== "cancelado";
  const pagado = s.pago === "online" && po !== null && po.aprobado;
  const enCola =
    !esperaPago && (s.estado === "pendiente" || s.estado === "aceptado" || s.estado === "en_preparacion");

  return (
    <div className="flex flex-col gap-6">
      <h1 className="cartel text-5xl">Tu pedido</h1>
      <p
        role="status"
        className={`rounded-md px-3 py-2 text-xl font-bold ${s.estado === "cancelado" ? "bg-danger text-bg" : "bg-primary text-on-primary"}`}
      >
        {etiquetaEstado(s.estado)}
      </p>
      {s.estado === "cancelado" && s.motivoCancelacion !== null && <p>Motivo: {s.motivoCancelacion}</p>}

      {s.estado !== "cancelado" && s.estado !== "entregado" && (
        <div className="flex flex-col gap-2">
          <p>
            Retiro: <span className="cifras font-bold">{retiroEtiqueta(s.retiroEn, s.loAntesPosible, zona)}</span>
          </p>
          {enCola && (
            <p className="text-text-muted">
              {s.pedidosAntes === 0
                ? "No hay pedidos antes que el tuyo."
                : `Pedidos antes que el tuyo: ${s.pedidosAntes}.`}
            </p>
          )}
          {demorado(s.estado, s.retiroEn, ahora) && (
            <p role="status" className="font-semibold">
              Tu pedido viene demorado. Gracias por la paciencia.
            </p>
          )}
        </div>
      )}

      <ul className="flex flex-col gap-1">
        {s.items.map((i, n) => (
          <li key={n} className="flex flex-col gap-2 border-b border-rule py-4">
            <p className="flex items-baseline justify-between gap-3 font-semibold">
              <span>
                {i.cantidad} × {i.nombre}
              </span>
              <span className="cifras">{formatearPesos(i.subtotal)}</span>
            </p>
            {i.variantes.length > 0 && <p className="text-sm text-text-muted">{i.variantes.join(" · ")}</p>}
            {i.notas !== null && <p className="text-sm text-text-muted">Nota: {i.notas}</p>}
          </li>
        ))}
      </ul>

      {po !== null && s.pago === "online" && s.estado !== "cancelado" && (
        <EstadoPagoOnline
          pagoOnline={po}
          onReintentar={() => pagarOnline({ token })}
          onPagarEnElLocal={() => pagarEnElLocal({ token })}
          mensajeError={mensajeDeError}
        />
      )}

      {s.estado !== "cancelado" && (
        <p className="flex items-baseline justify-between gap-3 rounded-lg border border-rule bg-surface p-5">
          <span className="font-semibold">
            {pagado ? "Total pagado" : esperaPago ? "Total a pagar online" : "Total a pagar al retirar"}
          </span>
          <span className="cifras text-2xl font-bold">{formatearPesos(s.total)}</span>
        </p>
      )}

      {s.estado === "pendiente" && !pagado && (
        <div className="flex flex-col gap-2">
          {error !== null && (
            <p role="alert" className="rounded-md bg-danger px-3 py-2 font-semibold text-bg">
              {error}
            </p>
          )}
          <button
            type="button"
            disabled={cancelando}
            onClick={async () => {
              setCancelando(true);
              setError(null);
              try {
                await cancelar({ token });
              } catch (err) {
                setError(mensajeDeError(err));
              }
              setCancelando(false);
            }}
            className="min-h-11 self-start rounded-md border border-rule px-4 font-semibold disabled:opacity-50"
          >
            {cancelando ? "Cancelando…" : "Cancelar pedido"}
          </button>
        </div>
      )}
    </div>
  );
}
