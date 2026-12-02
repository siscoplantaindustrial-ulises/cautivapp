"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { formatearPesos } from "@/lib/carta/dinero";
import { RUTA_TAKEAWAY } from "@/lib/takeaway/rutas";
import { demorado, etiquetaEstado, retiroEtiqueta } from "@/lib/takeaway/seguimiento";
import { botonSecundario, botonPrincipal } from "@/components/pagina-aviso";
import { insigniaAcento, tarjeta } from "@/components/acceso/estilos";
import { Grabado } from "@/components/ornamentos/grabado";
import { EstadoPagoOnline } from "@/components/pagos/estado-pago-online";
import { RecibosPorToken } from "@/components/recibos/lista-recibos";
import type { ConfigRecibo } from "@/lib/recibos/pdf";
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
export function Seguimiento({ token, zona, recibo }: { token: string; zona: string; recibo: ConfigRecibo }) {
  const s = useQuery(api.takeaway.seguimiento, { token });
  const cancelar = useMutation(api.takeaway.cancelarPorCliente);
  const pagarOnline = useMutation(api.takeaway.pagarOnline);
  const pagarEnElLocal = useMutation(api.takeaway.pagarEnElLocal);
  const ahora = useAhora();
  const [error, setError] = useState<string | null>(null);
  const [cancelando, setCancelando] = useState(false);
  // A second tap before the first settles must not fire the mutation again (blindaje-qa).
  const pagoEnCurso = useRef(false);
  const unaVez = async (accion: () => Promise<unknown>) => {
    if (pagoEnCurso.current) return null;
    pagoEnCurso.current = true;
    try {
      return await accion();
    } finally {
      pagoEnCurso.current = false;
    }
  };

  if (s === undefined) return <p className="text-text-muted">Cargando tu pedido…</p>;
  if (s === null) {
    return (
      <div className={`${tarjeta} relative flex flex-col items-start gap-4 overflow-hidden pb-20`}>
        <Grabado variante="rancho" className="absolute inset-x-0 bottom-0 opacity-25" />
        <p className="cartel relative text-2xl">Pedido no encontrado</p>
        <p className="relative font-serif text-lg text-text-muted italic">Revisá que el enlace esté completo.</p>
        <Link href={RUTA_TAKEAWAY} className={`${botonPrincipal} relative`}>
          Ver la carta
          <span aria-hidden="true">→</span>
        </Link>
      </div>
    );
  }

  const po = s.pagoOnline;
  const esperaPago = s.pago === "online" && po !== null && !po.aprobado && s.estado !== "cancelado";
  const pagado = s.pago === "online" && po !== null && po.aprobado;
  const enCola =
    !esperaPago && (s.estado === "pendiente" || s.estado === "aceptado" || s.estado === "en_preparacion");
  const raya = "border-t border-dashed border-ornament/70";

  return (
    <div className="flex flex-col gap-6">
      <h1 className="cartel text-5xl">Tu pedido</h1>

      {/* The order as a receipt: kraft ticket, amber state, dashed separators, an engraving at the foot. */}
      <div className="kraft relative flex flex-col gap-4 overflow-hidden px-5 pt-5 pb-24">
        <Grabado variante="llanura" className="absolute inset-x-0 bottom-0 opacity-25" />
        <p
          role="status"
          className={`relative self-start rounded-full px-5 py-2 font-sans text-lg font-bold shadow-sm ${s.estado === "cancelado" ? "bg-danger text-bg" : "bg-accent text-on-accent"}`}
        >
          {etiquetaEstado(s.estado)}
        </p>
        {s.estado === "cancelado" && s.motivoCancelacion !== null && <p className="relative">Motivo: {s.motivoCancelacion}</p>}

        {s.estado !== "cancelado" && s.estado !== "entregado" && (
          <div className={`relative flex flex-col gap-2 pt-4 ${raya}`}>
            <p>
              Retiro: <span className="cifras font-sans font-bold">{retiroEtiqueta(s.retiroEn, s.loAntesPosible, zona)}</span>
            </p>
            {enCola && (
              <p className="font-serif text-lg text-text-muted italic">
                {s.pedidosAntes === 0
                  ? "No hay pedidos antes que el tuyo."
                  : `Pedidos antes que el tuyo: ${s.pedidosAntes}.`}
              </p>
            )}
            {demorado(s.estado, s.retiroEn, ahora) && (
              <p role="status" className={`${insigniaAcento} self-start text-sm`}>
                Tu pedido viene demorado. Gracias por la paciencia.
              </p>
            )}
          </div>
        )}

        <ul className={`relative flex flex-col divide-y divide-dashed divide-ornament/70 ${raya}`}>
          {s.items.map((i, n) => (
            <li key={n} className="flex flex-col gap-1 py-3">
              <p className="flex items-baseline justify-between gap-3">
                <span className="font-display text-xl">
                  {i.cantidad} × {i.nombre}
                </span>
                <span className="cifras font-sans font-bold">{formatearPesos(i.subtotal)}</span>
              </p>
              {i.variantes.length > 0 && <p className="text-sm text-text-muted">{i.variantes.join(" · ")}</p>}
              {i.notas !== null && <p className="text-sm text-text-muted">Nota: {i.notas}</p>}
            </li>
          ))}
        </ul>

        {s.estado !== "cancelado" && (
          <p className={`relative flex items-baseline justify-between gap-3 pt-4 ${raya}`}>
            <span className="rotulo">
              {pagado ? "Total pagado" : esperaPago ? "Total a pagar online" : "Total a pagar al retirar"}
            </span>
            <span className="cifras font-sans text-4xl font-bold text-primary">{formatearPesos(s.total)}</span>
          </p>
        )}
      </div>

      {po !== null && s.pago === "online" && s.estado !== "cancelado" && (
        <EstadoPagoOnline
          pagoOnline={po}
          onReintentar={() => unaVez(() => pagarOnline({ token }))}
          onPagarEnElLocal={() => unaVez(() => pagarEnElLocal({ token }))}
          mensajeError={mensajeDeError}
        />
      )}

      {/* S3: shown once a receipt exists; this page is also the Mercado Pago return page. */}
      <RecibosPorToken token={token} config={recibo} />

      {s.estado === "pendiente" && !pagado && (
        <div className="flex flex-col gap-2">
          {error !== null && (
            <p role="alert" className="rounded-xl bg-danger px-3 py-2 font-semibold text-bg">
              {error}
            </p>
          )}
          <button
            type="button"
            disabled={cancelando}
            onClick={async () => {
              if (cancelando) return;
              setCancelando(true);
              setError(null);
              try {
                await cancelar({ token });
              } catch (err) {
                setError(mensajeDeError(err));
              }
              setCancelando(false);
            }}
            className={`${botonSecundario} self-start`}
          >
            {cancelando ? "Cancelando…" : "Cancelar pedido"}
          </button>
        </div>
      )}
    </div>
  );
}
