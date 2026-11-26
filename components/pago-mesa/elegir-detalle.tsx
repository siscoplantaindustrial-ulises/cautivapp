"use client";

import { TEXTOS_PAGO_MESA as t } from "@/bars/la-cautiva/textos-pago-mesa";
import { Chips } from "@/components/cuenta/chips";
import type { Cuenta } from "@/convex/_lib/cuenta";
import { formatearPesos } from "@/lib/carta/dinero";
import { alternarItem, fijarFraccion, fraccionesLibres, itemElegible, type SeleccionItems } from "@/lib/cobro-mesa/cobro-mesa";
import { estadoDeItem } from "@/lib/cuenta/cuenta";
import { personasQueDeben } from "@/lib/pago-mesa/por-items";

/** pago-por-items T4 (S5): «Pago lo de María». One big chip per person that still owes something; «Soy …» comes preselected. */
export function ElegirPersona({
  cuenta,
  personaId,
  alElegir,
  deshabilitado,
}: {
  cuenta: Cuenta;
  personaId: string | null;
  alElegir: (id: string | null) => void;
  deshabilitado: boolean;
}) {
  const deben = personasQueDeben(cuenta);
  if (deben.length === 0) return <p className="text-text-muted">{t.persona.nadie}</p>;
  const elegida = deben.find((p) => p.id === personaId);
  return (
    <div className="flex flex-col gap-2">
      <span className="font-semibold">{t.persona.elegir}</span>
      <Chips
        etiqueta={t.persona.elegir}
        opciones={deben.map((p) => ({ id: p.id, texto: p.nombre, detalle: formatearPesos(p.falta) }))}
        elegidas={personaId === null ? [] : [personaId]}
        alElegir={(id) => alElegir(id === personaId ? null : id)}
        deshabilitado={deshabilitado}
      />
      {elegida ? <p className="font-semibold">{t.persona.pagoLoDe(elegida.nombre)}</p> : null}
      <p className="text-sm text-text-muted">{t.persona.ayuda}</p>
    </div>
  );
}

/** pago-por-items T4 (S5 S6 S8): items and a fraction (1, 1/2 … 1/10). Taken, paid and bonificado items cannot be picked. */
export function ElegirItems({
  cuenta,
  seleccion,
  alCambiar,
  deshabilitado,
}: {
  cuenta: Cuenta;
  seleccion: SeleccionItems;
  alCambiar: (s: SeleccionItems) => void;
  deshabilitado: boolean;
}) {
  const filas = cuenta.items.flatMap((i) => (i.anulado || i.itemId === undefined ? [] : [{ ...i, itemId: i.itemId }]));
  if (filas.length === 0) return <p className="text-text-muted">{t.items.sinItems}</p>;
  return (
    <div className="flex flex-col gap-3">
      <span className="font-semibold">{t.items.elegir}</span>
      <p className="text-sm text-text-muted">{t.items.ayuda}</p>
      <ul className="flex max-h-[60vh] flex-col gap-2 overflow-y-auto overscroll-contain">
        {filas.map((i) => {
          const elegible = itemElegible(i);
          const elegido = Object.hasOwn(seleccion, i.itemId);
          const estado = estadoDeItem(i);
          const neto = i.subtotal - i.descuento;
          const motivo = elegible ? null : neto <= 0 ? t.items.bonificado : estado === "pagado" ? t.items.pagado : estado === "enProceso" ? t.items.enProceso : t.items.tomado;
          return (
            <li key={i.itemId} className={`flex flex-col gap-2 rounded-xl border p-3 ${elegido ? "border-primary ring-2 ring-primary/25" : "border-rule"}`}>
              <button
                type="button"
                aria-pressed={elegido}
                disabled={deshabilitado || (!elegible && !elegido)}
                onClick={() => alCambiar(alternarItem(seleccion, i))}
                className="flex min-h-14 w-full items-center justify-between gap-3 text-left disabled:opacity-60"
              >
                <span className="flex min-w-0 flex-col">
                  <span className="font-semibold">
                    {elegido ? "✓ " : ""}
                    {i.cantidad} × {i.nombre}
                  </span>
                  {i.opciones.length > 0 && <span className="text-sm text-text-muted">{i.opciones.join(" · ")}</span>}
                  {motivo && <span className="text-sm text-text-muted">{motivo}</span>}
                </span>
                <span className="cifras shrink-0">{formatearPesos(neto)}</span>
              </button>
              {elegido && (
                <Chips
                  etiqueta={t.items.fraccion}
                  opciones={fraccionesLibres(i.libre ?? { numerador: 1, denominador: 1 }).map((d) => ({ id: String(d), texto: d === 1 ? t.items.entero : t.items.parte(d) }))}
                  elegidas={[String(seleccion[i.itemId])]}
                  alElegir={(d) => alCambiar(fijarFraccion(seleccion, i.itemId, Number(d)))}
                  deshabilitado={deshabilitado}
                />
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
