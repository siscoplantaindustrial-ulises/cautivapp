"use client";

import { Fichas } from "@/components/panel/piezas";

/** Fichas de sectores de producción; el servidor valida la asignación. */
export function SelectorSectores({
  sectores,
  valor,
  onCambio,
  legend,
  ayuda,
}: {
  sectores: readonly { _id: string; nombre: string }[];
  valor: readonly string[];
  onCambio: (ids: string[]) => void;
  legend: string;
  ayuda: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Fichas
        leyenda={legend}
        opciones={sectores.map((s) => ({ valor: s._id, texto: s.nombre.charAt(0).toUpperCase() + s.nombre.slice(1) }))}
        elegidas={valor}
        onAlternar={(id) => onCambio(valor.includes(id) ? valor.filter((x) => x !== id) : [...valor, id])}
      />
      <p className="text-sm text-text-muted">{ayuda}</p>
    </div>
  );
}
