"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import { botonSecundario, insigniaAcento, tarjeta } from "@/components/acceso/estilos";
import { Guarda } from "@/components/guarda";
import { Esquinas } from "@/components/ornamentos/esquinas";
import { formatearPesos } from "@/lib/carta/dinero";
import { etiquetaEstado, franjaEtiqueta } from "@/lib/viandas/viandas";
import { EstadoPagoOnline } from "@/components/pagos/estado-pago-online";
import { RecibosPorToken } from "@/components/recibos/lista-recibos";
import type { ConfigRecibo } from "@/lib/recibos/pdf";
import { mensajeDeError } from "./error";

type Pedido = FunctionReturnType<typeof api.viandas.misPedidos>[number];

/** S3 S7: the customer's viandas, with Cancelar while the day is open. */
export function MisViandas({ recibo }: { recibo: ConfigRecibo }) {
  const pedidos = useQuery(api.viandas.misPedidos, {});
  if (pedidos === undefined || pedidos.length === 0) return null;
  return (
    <section aria-labelledby="mis-viandas" className="flex flex-col gap-3">
      <Guarda className="mb-2" />
      <h2 id="mis-viandas" className="cartel text-3xl">
        Mis viandas
      </h2>
      <ul className="flex flex-col gap-3">
        {pedidos.map((p) => (
          <PedidoFila key={p.token} pedido={p} recibo={recibo} />
        ))}
      </ul>
    </section>
  );
}

/** "2025-11-19" → "19/11". */
const fechaCorta = (fecha: string): string => `${fecha.slice(8, 10)}/${fecha.slice(5, 7)}`;

function PedidoFila({ pedido: p, recibo }: { pedido: Pedido; recibo: ConfigRecibo }) {
  const cancelar = useMutation(api.viandas.cancelar);
  const pagarOnline = useMutation(api.viandas.pagarOnline);
  const pagarEnElLocal = useMutation(api.viandas.pagarEnElLocal);
  const [error, setError] = useState<string | null>(null);
  const [cancelando, setCancelando] = useState(false);

  async function cancelarPedido() {
    setCancelando(true);
    setError(null);
    try {
      await cancelar({ token: p.token });
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setCancelando(false);
    }
  }

  return (
    <li className={`${tarjeta} relative flex flex-col gap-1.5`}>
      <Esquinas />
      <p className="flex items-baseline justify-between gap-3">
        <span className="font-display text-xl">
          {p.cantidad} × {p.plato}
          {p.guarnicion !== undefined && ` · ${p.guarnicion}`}
        </span>
        <span className="cifras font-sans font-bold text-primary">{formatearPesos(p.total)}</span>
      </p>
      <p className="text-sm text-text-muted">
        {fechaCorta(p.fecha)} · {franjaEtiqueta(p.franja)}
      </p>
      <p className="self-start">
        <span className={insigniaAcento}>{etiquetaEstado(p.estado)}</span>
      </p>
      <p className="text-sm text-text-muted">
        {p.pago === "online" ? (p.pagoOnline?.aprobado ? "Pagada online" : "Pago online") : "Pago al retirar"}
      </p>
      {p.pago === "online" && p.pagoOnline !== null && p.estado !== "cancelado" && (
        <EstadoPagoOnline
          pagoOnline={p.pagoOnline}
          onReintentar={() => pagarOnline({ token: p.token })}
          onPagarEnElLocal={() => pagarEnElLocal({ token: p.token })}
          mensajeError={mensajeDeError}
        />
      )}
      {error !== null && (
        <p role="alert" className="rounded-xl bg-danger px-3 py-2 font-semibold text-bg">
          {error}
        </p>
      )}
      <RecibosPorToken token={p.token} config={recibo} compacto />
      {p.cancelable && (
        <button
          type="button"
          disabled={cancelando}
          onClick={() => void cancelarPedido()}
          className={`${botonSecundario} self-start`}
        >
          {cancelando ? "Cancelando…" : "Cancelar"}
        </button>
      )}
    </li>
  );
}
