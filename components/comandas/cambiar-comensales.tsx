"use client";

import { useMutation } from "convex/react";
import { useState } from "react";
import type { BarCopy } from "@/bars";
import { TEXTOS_COMANDAS as t } from "@/bars/la-cautiva/textos-comandas";
import { botonPrincipal, botonSecundario, tarjeta } from "@/components/acceso/estilos";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { ajustarComensales } from "@/lib/comandas/comensales";

/** Where the stepper starts when nobody said how many they are. */
const SIN_CANTIDAD = 2;

/**
 * pago-por-items S12: the comensales of the open table and a compact way for the waiter to change
 * them (big tap targets). The server rejects going below the fixed parts or the loaded names with a
 * message that is shown as it comes.
 */
export function CambiarComensales({ mesaId, comensales, puedeCambiar, copy }: { mesaId: string; comensales: number | null; puedeCambiar: boolean; copy: BarCopy }) {
  const cambiar = useMutation(api.mesas.cambiarComensales);
  const accion = useAccion(copy.erroresApi);
  const [editando, setEditando] = useState(false);
  const [valor, setValor] = useState(comensales ?? SIN_CANTIDAD);

  function abrir() {
    setValor(comensales ?? SIN_CANTIDAD);
    setEditando(true);
  }

  async function guardar() {
    const ok = await accion.correr(() => cambiar({ mesaId: mesaId as Id<"tables">, comensales: valor }), t.cambiarComensales.hecho(valor));
    if (ok) setEditando(false);
  }

  if (!editando || !puedeCambiar) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-text-muted">{comensales === null ? t.sinCantidad : t.comensales(comensales)}</p>
        {puedeCambiar && (
          <button type="button" className={`${botonSecundario} min-h-12 px-4`} onClick={abrir}>
            {comensales === null ? t.cambiarComensales.indicar : t.cambiarComensales.cambiar}
          </button>
        )}
        <Avisos error={accion.error} hecho={accion.hecho} />
      </div>
    );
  }

  return (
    <section aria-label={t.cambiarComensales.titulo} className={`${tarjeta} flex flex-col gap-3`}>
      <p className="font-semibold">{t.cambiarComensales.titulo}</p>
      <div className="grid grid-cols-[3.5rem_1fr_3.5rem] items-center gap-3">
        <button
          type="button"
          aria-label={t.cambiarComensales.menos}
          className={`${botonSecundario} min-h-14`}
          disabled={accion.pendiente}
          onClick={() => setValor((v) => ajustarComensales(v, -1))}
        >
          −
        </button>
        <p role="status" className="text-center text-3xl font-bold">
          {valor}
        </p>
        <button
          type="button"
          aria-label={t.cambiarComensales.mas}
          className={`${botonSecundario} min-h-14`}
          disabled={accion.pendiente}
          onClick={() => setValor((v) => ajustarComensales(v, 1))}
        >
          +
        </button>
      </div>
      <p className="text-sm text-text-muted">{t.cambiarComensales.ayuda}</p>
      <Avisos error={accion.error} hecho={null} />
      <div className="grid grid-cols-2 gap-3">
        <button type="button" className={`${botonSecundario} min-h-12`} disabled={accion.pendiente} onClick={() => setEditando(false)}>
          {t.cambiarComensales.cancelar}
        </button>
        <button type="button" className={`${botonPrincipal} min-h-12`} disabled={accion.pendiente || valor === comensales} onClick={guardar}>
          {t.cambiarComensales.guardar}
        </button>
      </div>
    </section>
  );
}
