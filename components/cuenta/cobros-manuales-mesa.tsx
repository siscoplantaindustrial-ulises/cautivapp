"use client";

import { useMutation } from "convex/react";
import { useState } from "react";
import type { BarCopy } from "@/bars";
import { TEXTOS_COBRO_MESA as t } from "@/bars/la-cautiva/textos-cobro-mesa";
import { botonPeligro, botonSecundario, campo, etiqueta, insignia, insigniaAcento, tarjeta } from "@/components/acceso/estilos";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { formatearPesos } from "@/lib/carta/dinero";
import { motivoDeAnulacion, MOTIVO_ANULACION_MAX, puedeAnularPago, vistaDeCobro } from "@/lib/cobro-mesa/cobro-mesa";
import { MEDIOS_PAGO } from "@/lib/pagos/devolucion";

/** What the list needs of each manual session payment (`pagosMesa:cobrosDeMesa`). */
export type CobroManualMesa = {
  _id: string;
  medio: string;
  estado: string;
  monto: number;
  propina: number;
  creadoEn: number;
  registradoPor: string;
  anuladoPor?: string;
  motivoAnulacion?: string;
};

/** S11: los cobros manuales de la mesa; "Anular" (con motivo obligatorio) solo con `payments.void`. */
export function CobrosManualesMesa({ cobros, permisos, copy }: { cobros: readonly CobroManualMesa[]; permisos: readonly string[]; copy: BarCopy }) {
  const anular = useMutation(api.pagosMesa.anular);
  const accion = useAccion(copy.erroresApi);
  const [anulando, setAnulando] = useState<string | null>(null);
  const [motivo, setMotivo] = useState("");
  const valido = motivoDeAnulacion(motivo);

  return (
    <section aria-label={t.cobros.titulo} className={`${tarjeta} flex flex-col gap-3`}>
      <h3 className="font-semibold">{t.cobros.titulo}</h3>
      <Avisos error={accion.error} hecho={accion.hecho} />
      {cobros.length === 0 ? (
        <p className="text-text-muted">{t.cobros.vacio}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {cobros.map((c) => {
            const vista = vistaDeCobro(c.estado);
            const anulado = vista === "anulado";
            const pendiente = vista === "pendiente";
            return (
              <li key={c._id} className={`flex flex-col gap-2 border-b border-rule pb-3 last:border-0 ${pendiente ? "rounded-xl border-2 border-dashed border-accent bg-accent/10 p-3" : ""}`}>
                <div className="flex items-start justify-between gap-3">
                  <span className={`cifras font-semibold ${anulado ? "line-through text-text-muted" : ""}`}>{formatearPesos(c.monto + c.propina)}</span>
                  <span className={pendiente ? insigniaAcento : insignia}>{anulado ? t.cobros.anulado : pendiente ? t.cobros.pendiente : (MEDIOS_PAGO[c.medio] ?? c.medio)}</span>
                </div>
                <p className="text-sm text-text-muted">
                  {(anulado || pendiente) && `${MEDIOS_PAGO[c.medio] ?? c.medio} · `}
                  {t.cobros.registradoPor(c.registradoPor)} · {new Date(c.creadoEn).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" })}
                  {c.propina > 0 && ` · ${t.cobros.desglose(formatearPesos(c.monto), formatearPesos(c.propina))}`}
                </p>
                {anulado && c.motivoAnulacion && (
                  <p className="text-sm text-text-muted">{t.cobros.anuladoPor(c.anuladoPor ?? "", c.motivoAnulacion)}</p>
                )}
                {puedeAnularPago(c, permisos) && anulando !== c._id && (
                  <button
                    type="button"
                    className={`${botonPeligro} w-full`}
                    disabled={accion.pendiente}
                    onClick={() => {
                      setAnulando(c._id);
                      setMotivo("");
                    }}
                  >
                    {t.cobros.anular}
                  </button>
                )}
                {anulando === c._id && (
                  <form
                    className="flex flex-col gap-3"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (valido === null) return;
                      const ok = await accion.correr(() => anular({ pagoId: c._id as Id<"payments">, motivo: valido }), t.cobros.hecho);
                      if (ok) setAnulando(null);
                    }}
                  >
                    <label className={etiqueta}>
                      {t.cobros.motivo}
                      <input className={campo} maxLength={MOTIVO_ANULACION_MAX} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
                      <span className="font-normal">{t.cobros.motivoAyuda}</span>
                    </label>
                    <div className="flex flex-col gap-3">
                      <button type="submit" className={`${botonPeligro} w-full`} disabled={valido === null || accion.pendiente}>
                        {t.cobros.confirmarAnular}
                      </button>
                      <button type="button" className={`${botonSecundario} min-h-12 w-full`} onClick={() => setAnulando(null)}>
                        {t.cobros.cancelar}
                      </button>
                    </div>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
