"use client";

import { useMutation } from "convex/react";
import { useRef } from "react";
import type { BarCopy } from "@/bars";
import { TEXTOS_COBRO_MESA as t } from "@/bars/la-cautiva/textos-cobro-mesa";
import { botonPeligro, insignia } from "@/components/acceso/estilos";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { formatearPesos } from "@/lib/carta/dinero";
import { pagosMpDeMesa, puedeCancelarPagoMp, puedeResolverPedido, type PagoMpDeMesa } from "@/lib/cobro-mesa/cobro-mesa";

const hora = (ms: number) => new Date(ms).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" });

/**
 * pago-en-mesa T10 (S19, L16): los pagos con Mercado Pago que los comensales dejaron pendientes (quién, cuándo,
 * cuánto), aparte de los pedidos de efectivo / tarjeta. El mozo solo puede cancelar: no hay "Cobrado", porque un pago de
 * Mercado Pago lo aprueba solamente Mercado Pago. Cancelar le pregunta a Mercado Pago primero; si ya cobró, se rechaza.
 */
export function PagosMpDeMesa({ pagos, permisos, copy }: { pagos: readonly PagoMpDeMesa[] | null | undefined; permisos: readonly string[]; copy: BarCopy }) {
  const lista = pagosMpDeMesa(pagos);
  if (lista.length === 0 || !puedeResolverPedido(permisos)) return null;
  return (
    <section aria-label={t.pagosMp.titulo} className="papel flex flex-col gap-4 border-2 border-rule p-4">
      <div className="flex flex-col gap-1">
        <h3 className="cartel text-2xl">{t.pagosMp.titulo}</h3>
        <p className="text-sm text-text-muted">{t.pagosMp.ayuda}</p>
      </div>
      <ul className="flex flex-col gap-4">
        {lista.map((p) => (
          <PagoMp key={p._id} pago={p} permisos={permisos} copy={copy} />
        ))}
      </ul>
    </section>
  );
}

function PagoMp({ pago, permisos, copy }: { pago: PagoMpDeMesa; permisos: readonly string[]; copy: BarCopy }) {
  const cancelar = useMutation(api.pagosMesa.cancelarPagoMp);
  const accion = useAccion(copy.erroresApi);
  const enCurso = useRef(false);
  const puede = puedeCancelarPagoMp(pago, permisos);
  const estado = t.pagosMp.estados[pago.estado as keyof typeof t.pagosMp.estados] ?? pago.estado;

  async function pedirCancelacion() {
    if (enCurso.current) return;
    enCurso.current = true;
    try {
      await accion.correr(() => cancelar({ pagoId: pago._id as Id<"payments"> }), t.pagosMp.hecho);
    } finally {
      enCurso.current = false;
    }
  }

  return (
    <li className="flex flex-col gap-3 border-b border-rule pb-4 last:border-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-lg font-semibold">{pago.comensal === undefined ? t.pagosMp.titulo : t.pagosMp.comensal(pago.comensal)}</span>
        <span className={insignia}>{estado}</span>
      </div>
      <dl className="cifras flex flex-col gap-1">
        <Fila nombre={t.pagosMp.monto} valor={formatearPesos(pago.monto)} />
        {pago.propina > 0 && <Fila nombre={t.pagosMp.propina} valor={formatearPesos(pago.propina)} />}
        <Fila nombre={t.pagosMp.total} valor={formatearPesos(pago.total)} fuerte />
      </dl>
      <p className="text-sm text-text-muted">{t.pagosMp.hora(hora(pago.creadoEn))}</p>
      {pago.cancelando && <p role="status" className="text-sm text-text-muted">{t.pagosMp.cancelandoEnMp}</p>}
      {pago.rechazo !== null && <p role="alert" className="font-semibold text-danger">{pago.rechazo}</p>}
      <Avisos error={accion.error} hecho={accion.hecho} />
      <button type="button" className={`${botonPeligro} min-h-12 w-full`} disabled={!puede || accion.pendiente} onClick={pedirCancelacion}>
        {accion.pendiente || pago.cancelando ? t.pagosMp.cancelando : t.pagosMp.cancelar}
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
