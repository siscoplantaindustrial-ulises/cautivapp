"use client";

import { useMutation } from "convex/react";
import { useRef, useState } from "react";
import type { BarCopy } from "@/bars";
import { TEXTOS_CUENTA } from "@/bars/la-cautiva/textos-cuenta";
import { botonPrincipal, botonSecundario, campo, etiqueta, tarjeta } from "@/components/acceso/estilos";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { COMODIN_DESCRIPCION_MAX } from "@/convex/_lib/pedidos";
import { formatearPesos } from "@/lib/carta/dinero";
import { nuevaClave } from "@/lib/comandas/comanda";
import { validarComodin } from "@/lib/comandas/comodin";

const t = TEXTOS_CUENTA.comodin;

/** Ítem comodín: adds something that is not on the carta (e.g. lending the asador) to the table's bill. */
export function AgregarComodin({ mesaId, copy }: { mesaId: Id<"tables">; copy: BarCopy }) {
  const agregar = useMutation(api.comandas.agregarComodin);
  const accion = useAccion(copy.erroresApi);
  const [abierto, setAbierto] = useState(false);
  const [descripcion, setDescripcion] = useState("");
  const [monto, setMonto] = useState("");
  const [intento, setIntento] = useState(false);
  // One key per opening of the form, reused on retries and double taps: it never charges twice.
  const clave = useRef<string | null>(null);
  const enCurso = useRef(false);
  const revision = validarComodin({ descripcion, monto });
  const errores = intento && !revision.ok ? revision.errores : {};

  function abrir() {
    clave.current = nuevaClave();
    setDescripcion("");
    setMonto("");
    setIntento(false);
    setAbierto(true);
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (enCurso.current) return;
    setIntento(true);
    if (!revision.ok) return;
    enCurso.current = true;
    const ok = await accion.correr(
      () => agregar({ mesaId, clave: clave.current!, descripcion: revision.descripcion, monto: revision.monto }),
      t.hecho(revision.descripcion, formatearPesos(revision.monto)),
    );
    enCurso.current = false;
    if (ok) setAbierto(false);
  }

  if (!abierto) {
    return (
      <div className="flex flex-col gap-3">
        <button type="button" className={`${botonSecundario} min-h-12 self-start`} onClick={abrir}>
          {t.boton}
        </button>
        <Avisos error={null} hecho={accion.hecho} />
      </div>
    );
  }

  return (
    <form aria-label={t.titulo} onSubmit={enviar} noValidate className={`${tarjeta} flex flex-col gap-3 border-2 border-primary`}>
      <h3 className="cartel text-xl">{t.titulo}</h3>
      <p className="text-sm text-text-muted">{t.ayuda}</p>
      <label className={etiqueta}>
        {t.descripcion}
        <input className={campo} maxLength={COMODIN_DESCRIPCION_MAX} placeholder={t.descripcionEjemplo} value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />
        {errores.descripcion && <span role="alert" className="font-semibold text-danger">{t.errores.descripcion}</span>}
      </label>
      <label className={etiqueta}>
        {t.monto}
        <input className={campo} inputMode="decimal" placeholder={t.montoEjemplo} value={monto} onChange={(e) => setMonto(e.target.value)} />
        {errores.monto && <span role="alert" className="font-semibold text-danger">{t.errores.monto}</span>}
      </label>
      <Avisos error={accion.error} hecho={null} />
      <div className="flex gap-3">
        <button type="submit" className={botonPrincipal} disabled={accion.pendiente}>
          {accion.pendiente ? t.agregando : t.agregar}
        </button>
        <button type="button" className={botonSecundario} disabled={accion.pendiente} onClick={() => setAbierto(false)}>
          {t.cancelar}
        </button>
      </div>
    </form>
  );
}
