"use client";

import { useMutation } from "convex/react";
import { useRef, useState } from "react";
import type { BarCopy } from "@/bars";
import { useAcceso } from "@/components/acceso/contexto";
import { botonPrincipal, campo, etiqueta, tarjeta } from "@/components/acceso/estilos";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { useConsultaViva } from "@/components/sin-conexion/use-consulta";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { rellenar } from "@/lib/acceso/personal";
import { formatearPesos } from "@/lib/carta/dinero";
import { nuevaClave } from "@/lib/comandas/comanda";
import { puedeDescontar } from "@/lib/descuentos/descuentos";
import { alternarItem, presentesValidos } from "@/lib/mozo-mesas/reservas";

/**
 * reservas S10 (descuentos R6): el beneficio del anfitrión de la mesa con reserva asociada. El mozo confirma
 * los presentes (5 o más) y marca los ítems del anfitrión (quien reservó): quedan bonificados al 100 %.
 */
export function AnfitrionMesa({ mesaId, copy }: { mesaId: string; copy: BarCopy }) {
  const t = copy.reservasMesa.anfitrion;
  const permisos = useAcceso()?.permisos ?? [];
  const datos = useConsultaViva(api.descuentos.anfitrion, puedeDescontar(permisos) ? { mesaId } : "skip");
  const aplicar = useMutation(api.descuentos.aplicarAnfitrion);
  const accion = useAccion(copy.erroresApi);
  // One key per opening of the form, reused on retries and double taps (as the manual discount).
  const clave = useRef<string | null>(null);
  const enCurso = useRef(false);
  const [presentes, setPresentes] = useState("");
  const [elegidos, setElegidos] = useState<string[]>([]);
  const [intento, setIntento] = useState(false);
  if (!puedeDescontar(permisos) || datos === undefined || datos.reserva === null) return null;

  const n = presentesValidos(presentes);
  const elegibles = datos.items.filter((i) => i.elegible);
  const errorPresentes = intento && n === null;
  const errorItems = intento && elegidos.length === 0;

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (enCurso.current) return;
    setIntento(true);
    if (n === null || elegidos.length === 0) return;
    enCurso.current = true;
    clave.current ??= nuevaClave();
    await accion.correr(
      () => aplicar({ mesaId, clave: clave.current!, presentes: n, itemIds: elegidos as Id<"orderItems">[] }),
      t.aplicado,
    );
    enCurso.current = false;
  }

  return (
    <section aria-label={t.titulo} className={`${tarjeta} flex flex-col gap-3`}>
      <h2 className="cartel text-xl">{t.titulo}</h2>
      <p className="font-semibold">{rellenar(t.anfitrionEs, { nombre: datos.reserva.nombre })}</p>
      {datos.aplicado ? (
        <p role="status" className="font-semibold text-success">{t.yaAplicado}</p>
      ) : (
        <form onSubmit={enviar} noValidate className="flex flex-col gap-3">
          <p className="text-sm text-text-muted">{t.ayuda}</p>
          <label className={etiqueta}>
            {t.presentes}
            <input className={campo} type="number" inputMode="numeric" min={5} max={50} value={presentes} onChange={(e) => setPresentes(e.target.value)} />
            <span className="font-normal">{t.presentesAyuda}</span>
            {errorPresentes && <span role="alert" className="font-semibold text-danger">{t.presentesInvalido}</span>}
          </label>
          <fieldset className="flex flex-col gap-2">
            <legend className="font-semibold">{t.items}</legend>
            {elegibles.length === 0 && <p className="text-text-muted">{t.sinItems}</p>}
            {elegibles.map((i) => (
              <label key={i.itemId} className="flex min-h-11 items-center gap-3">
                <input type="checkbox" className="size-5" checked={elegidos.includes(i.itemId)} onChange={() => setElegidos(alternarItem(elegidos, i.itemId))} />
                <span className="flex-1">{rellenar(t.item, { cantidad: i.cantidad, nombre: i.nombre })}</span>
                <span className="cifras text-sm text-text-muted">{formatearPesos(i.neto)}</span>
              </label>
            ))}
            {errorItems && <span role="alert" className="font-semibold text-danger">{t.sinElegir}</span>}
          </fieldset>
          <Avisos error={accion.error} hecho={null} />
          <button type="submit" className={`${botonPrincipal} min-h-12 self-start`} disabled={accion.pendiente}>
            {accion.pendiente ? t.aplicando : t.aplicar}
          </button>
        </form>
      )}
      {datos.aplicado && <Avisos error={accion.error} hecho={accion.hecho} />}
    </section>
  );
}
