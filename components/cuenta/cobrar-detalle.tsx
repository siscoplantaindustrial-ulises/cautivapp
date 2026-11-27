"use client";

import { TEXTOS_COBRO_MESA as t } from "@/bars/la-cautiva/textos-cobro-mesa";
import { Chips } from "@/components/cuenta/chips";
import type { Cuenta } from "@/convex/_lib/cuenta";
import { formatearPesos } from "@/lib/carta/dinero";
import { alternarItem, fijarFraccion, fraccionesLibres, itemElegible, type SeleccionItems } from "@/lib/cobro-mesa/cobro-mesa";
import { estadoDeItem } from "@/lib/cuenta/cuenta";

/** pago-por-items S5 (T3): "Cobrar lo de María": the people that still owe something, one big chip each. */
export function ElegirPersonaCobro({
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
  const deben = (cuenta.porPersona?.personas ?? []).filter((p) => p.falta > 0);
  if (deben.length === 0) return <p className="text-sm text-text-muted">{t.cobrar.persona.nadie}</p>;
  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-semibold text-text-muted">{t.cobrar.persona.elegir}</span>
      <Chips
        etiqueta={t.cobrar.persona.elegir}
        opciones={deben.map((p) => ({ id: p.id, texto: p.nombre, detalle: formatearPesos(p.falta) }))}
        elegidas={personaId === null ? [] : [personaId]}
        alElegir={(id) => alElegir(id === personaId ? null : id)}
        deshabilitado={deshabilitado}
      />
    </div>
  );
}

/** pago-por-items S5 S6 S8 (T3): picks items and fractions (1, 1/2 … 1/10). A taken or bonificado item cannot be picked. */
export function ElegirItemsCobro({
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
  if (filas.length === 0) return <p className="text-sm text-text-muted">{t.cobrar.items.sinItems}</p>;
  return (
    <div className="flex flex-col gap-3">
      <span className="text-sm font-semibold text-text-muted">{t.cobrar.items.elegir}</span>
      <p className="text-sm text-text-muted">{t.cobrar.items.ayuda}</p>
      <ul className="flex flex-col gap-2">
        {filas.map((i) => {
          const elegible = itemElegible(i);
          const elegido = Object.hasOwn(seleccion, i.itemId);
          const estado = estadoDeItem(i);
          const neto = i.subtotal - i.descuento;
          const motivo = elegible ? null : neto <= 0 ? t.cobrar.items.bonificado : estado === "pagado" ? t.cobrar.items.pagado : t.cobrar.items.tomado;
          return (
            <li key={i.itemId} className={`flex flex-col gap-2 rounded-xl border p-3 ${elegido ? "border-primary ring-2 ring-primary/25" : "border-rule"}`}>
              <button
                type="button"
                aria-pressed={elegido}
                disabled={deshabilitado || (!elegible && !elegido)}
                onClick={() => alCambiar(alternarItem(seleccion, i))}
                className="flex min-h-12 w-full items-center justify-between gap-3 text-left disabled:opacity-60"
              >
                <span className="flex min-w-0 flex-col">
                  <span className="font-semibold">
                    {elegido ? "✓ " : ""}
                    {i.cantidad} × {i.nombre}
                  </span>
                  {i.opciones.length > 0 && <span className="text-sm text-text-muted">{i.opciones.join(" · ")}</span>}
                  {motivo && <span className="text-sm text-text-muted">{motivo}</span>}
                  {elegible && estado === "enProceso" && <span className="text-sm text-text-muted">{t.cobrar.items.enProceso}</span>}
                </span>
                <span className="cifras shrink-0">{formatearPesos(neto)}</span>
              </button>
              {elegido && (
                <Chips
                  etiqueta={t.cobrar.items.fraccion}
                  opciones={fraccionesLibres(i.libre ?? { numerador: 1, denominador: 1 }).map((d) => ({ id: String(d), texto: d === 1 ? t.cobrar.items.entero : t.cobrar.items.parte(d) }))}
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
