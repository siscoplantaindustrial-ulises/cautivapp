"use client";

import { useMutation } from "convex/react";
import { useState } from "react";
import type { BarCopy } from "@/bars";
import { TEXTOS_MOZO_MESAS as t } from "@/bars/la-cautiva/textos-mozo-mesas";
import { botonPrincipal, botonSecundario, campo, etiqueta, tarjeta } from "@/components/acceso/estilos";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

/** Mismo tope que el servidor (`REFERENCIA_MAX`). */
export const REFERENCIA_MAX = 40;

/** Campo para cargar la referencia al abrir la mesa. */
export function CampoReferencia({ valor, alCambiar }: { valor: string; alCambiar: (v: string) => void }) {
  return (
    <label className={etiqueta}>
      {t.referencia.etiqueta}
      <input className={campo} value={valor} maxLength={REFERENCIA_MAX} placeholder={t.referencia.placeholder} onChange={(e) => alCambiar(e.target.value)} />
      <span className="font-normal">{t.referencia.ayuda}</span>
    </label>
  );
}

/**
 * La referencia de la mesa abierta, con un botón para agregarla, cambiarla o quitarla (se guarda vacía).
 * Solo se puede editar con `tables.open`; sin permiso se muestra, si hay.
 */
export function ReferenciaDeMesa({ mesaId, referencia, puedeCambiar, copy }: { mesaId: Id<"tables">; referencia: string | null; puedeCambiar: boolean; copy: BarCopy }) {
  const cambiar = useMutation(api.mesas.cambiarReferencia);
  const accion = useAccion(copy.erroresApi);
  const [editando, setEditando] = useState(false);
  const [valor, setValor] = useState("");

  function abrir() {
    setValor(referencia ?? "");
    setEditando(true);
  }

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    const nueva = valor.trim();
    const ok = await accion.correr(() => cambiar({ mesaId, referencia: nueva }), nueva === "" ? t.referencia.quitada : t.referencia.hecho);
    if (ok) setEditando(false);
  }

  if (!editando || !puedeCambiar) {
    if (referencia === null && !puedeCambiar) return null;
    return (
      <div className="flex flex-wrap items-center gap-3">
        {referencia !== null && <p className="text-lg font-semibold text-accent">“{referencia}”</p>}
        {puedeCambiar && (
          <button type="button" className={`${botonSecundario} min-h-12 px-4`} onClick={abrir}>
            {referencia === null ? t.referencia.agregar : t.referencia.cambiar}
          </button>
        )}
        <Avisos error={accion.error} hecho={accion.hecho} />
      </div>
    );
  }

  return (
    <form aria-label={t.referencia.titulo} onSubmit={guardar} className={`${tarjeta} flex flex-col gap-3`}>
      <CampoReferencia valor={valor} alCambiar={setValor} />
      <Avisos error={accion.error} hecho={null} />
      <div className="grid grid-cols-2 gap-3">
        <button type="button" className={`${botonSecundario} min-h-12`} disabled={accion.pendiente} onClick={() => setEditando(false)}>
          {t.referencia.cancelar}
        </button>
        <button type="submit" className={`${botonPrincipal} min-h-12`} disabled={accion.pendiente || valor.trim() === (referencia ?? "")}>
          {t.referencia.guardar}
        </button>
      </div>
    </form>
  );
}
