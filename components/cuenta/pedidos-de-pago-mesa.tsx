"use client";

import { useMutation } from "convex/react";
import { useRef } from "react";
import type { BarCopy } from "@/bars";
import { TEXTOS_COBRO_MESA as t } from "@/bars/la-cautiva/textos-cobro-mesa";
import { botonPeligro, botonPrincipal, insigniaAcento } from "@/components/acceso/estilos";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { formatearPesos } from "@/lib/carta/dinero";
import { puedeResolverPedido, type PedidoDePago } from "@/lib/cobro-mesa/cobro-mesa";

const hora = (ms: number) => new Date(ms).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" });

/**
 * pago-en-mesa S15 S17: lo que los comensales piden pagar en efectivo o con tarjeta, arriba de todo en la
 * Cuenta. "Cobrado" es idempotente en el servidor y acá además se ignora el segundo toque; "Cancelar" lo libera.
 */
export function PedidosDePagoMesa({ pedidos, permisos, copy, alCobrar }: { pedidos: readonly PedidoDePago[]; permisos: readonly string[]; copy: BarCopy; alCobrar: (total: number) => void }) {
  if (pedidos.length === 0 || !puedeResolverPedido(permisos)) return null;
  return (
    <section aria-label={t.pedidos.titulo} className="papel flex flex-col gap-4 border-2 border-accent p-4 ring-4 ring-accent/30">
      <div className="flex flex-col gap-1">
        <h3 className="cartel text-2xl">{t.pedidos.titulo}</h3>
        <p className="text-sm text-text-muted">{t.pedidos.ayuda}</p>
      </div>
      <ul className="flex flex-col gap-4">
        {pedidos.map((p) => (
          <Pedido key={p._id} pedido={p} copy={copy} alCobrar={alCobrar} />
        ))}
      </ul>
    </section>
  );
}

function Pedido({ pedido, copy, alCobrar }: { pedido: PedidoDePago; copy: BarCopy; alCobrar: (total: number) => void }) {
  const confirmar = useMutation(api.pagosMesa.confirmarPedido);
  const cancelar = useMutation(api.pagosMesa.cancelarPedido);
  const accion = useAccion(copy.erroresApi);
  const enCurso = useRef(false);
  const pagoId = pedido._id as Id<"payments">;
  const medio = t.pedidos.medios[pedido.medio as keyof typeof t.pedidos.medios] ?? pedido.medio;

  async function resolver(hacer: () => Promise<unknown>, hecho: string, alOk?: () => void) {
    if (enCurso.current) return;
    enCurso.current = true;
    try {
      if (await accion.correr(hacer, hecho)) alOk?.(); // the row may unmount: the parent keeps the notice
    } finally {
      enCurso.current = false;
    }
  }

  return (
    <li className="flex flex-col gap-3 border-b border-rule pb-4 last:border-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-lg font-semibold">{t.pedidos.quierePagar(medio)}</span>
        <span className={insigniaAcento}>{medio}</span>
      </div>
      <dl className="cifras flex flex-col gap-1">
        <Fila nombre={t.pedidos.monto} valor={formatearPesos(pedido.monto)} />
        {pedido.propina > 0 && <Fila nombre={t.pedidos.propina} valor={formatearPesos(pedido.propina)} />}
        <Fila nombre={t.pedidos.total} valor={formatearPesos(pedido.total)} fuerte />
      </dl>
      <p className="text-sm text-text-muted">{t.pedidos.hora(hora(pedido.creadoEn))}</p>
      <Avisos error={accion.error} hecho={null} />
      <button
        type="button"
        className={`${botonPrincipal} min-h-14 w-full text-lg`}
        disabled={accion.pendiente}
        onClick={() => resolver(() => confirmar({ pagoId }), t.pedidos.hechoCobrado(formatearPesos(pedido.total)), () => alCobrar(pedido.total))}
      >
        {accion.pendiente ? t.pedidos.cobrando : t.pedidos.cobrado}
      </button>
      <button
        type="button"
        className={`${botonPeligro} min-h-12 w-full`}
        disabled={accion.pendiente}
        onClick={() => resolver(() => cancelar({ pagoId }), t.pedidos.hechoCancelado)}
      >
        {t.pedidos.cancelar}
      </button>
    </li>
  );
}

function Fila({ nombre, valor, fuerte }: { nombre: string; valor: string; fuerte?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 ${fuerte ? "text-xl font-bold" : ""}`}>
      <dt>{nombre}</dt>
      <dd>{valor}</dd>
    </div>
  );
}
