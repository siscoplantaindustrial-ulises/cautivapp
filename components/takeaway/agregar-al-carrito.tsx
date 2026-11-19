"use client";

import Link from "next/link";
import { useState } from "react";
import { formatearPesos } from "@/lib/carta/dinero";
import { RUTA_CARRITO } from "@/lib/takeaway/rutas";
import { NOTAS_MAX, CANTIDAD_MAX } from "@/lib/takeaway/carrito";
import { useCarrito } from "./use-carrito";

/** S2: notes, quantity and "Agregar al pedido" for the plato on screen (variants are chosen above). */
export function AgregarAlCarrito({
  productId,
  nombre,
  opciones,
  variantes,
  precioUnitario,
}: {
  productId: string;
  nombre: string;
  opciones: string[];
  variantes: string[];
  /** Server price for the current selection; null while it is not known or the selection is incomplete. */
  precioUnitario: number | null;
}) {
  const { agregar } = useCarrito();
  const [notas, setNotas] = useState("");
  const [cantidad, setCantidad] = useState(1);
  const [agregado, setAgregado] = useState(false);

  return (
    <div className="flex flex-col gap-4">
      <label className="flex flex-col gap-2">
        <span className="font-semibold">Notas para la cocina</span>
        <textarea
          value={notas}
          maxLength={NOTAS_MAX}
          rows={2}
          onChange={(e) => setNotas(e.target.value)}
          placeholder="Ej.: sin cebolla"
          className="rounded-md border border-rule bg-bg px-3 py-2"
        />
        <span className="cifras self-end text-xs text-text-muted">
          {notas.length}/{NOTAS_MAX}
        </span>
      </label>
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-1" role="group" aria-label="Cantidad">
          <button
            type="button"
            aria-label="Menos"
            disabled={cantidad <= 1}
            onClick={() => setCantidad((c) => c - 1)}
            className="size-11 rounded-md border border-rule font-bold disabled:text-text-muted"
          >
            −
          </button>
          <span className="cifras w-8 text-center text-lg font-bold" aria-live="polite">
            {cantidad}
          </span>
          <button
            type="button"
            aria-label="Más"
            disabled={cantidad >= CANTIDAD_MAX}
            onClick={() => setCantidad((c) => c + 1)}
            className="size-11 rounded-md border border-rule font-bold disabled:text-text-muted"
          >
            +
          </button>
        </div>
        <button
          type="button"
          disabled={precioUnitario === null}
          onClick={() => {
            if (precioUnitario === null) return;
            agregar({ productId, nombre, opciones, variantes, precioUnitario, notas, cantidad });
            setAgregado(true);
            setNotas("");
            setCantidad(1);
          }}
          className="min-h-11 flex-1 rounded-md bg-primary px-4 font-semibold text-on-primary disabled:opacity-50"
        >
          Agregar al pedido{precioUnitario !== null && ` · ${formatearPesos(precioUnitario * cantidad)}`}
        </button>
      </div>
      {agregado && (
        <p role="status" className="text-sm">
          Agregado al pedido.{" "}
          <Link href={RUTA_CARRITO} className="font-semibold underline underline-offset-4">
            Ver pedido
          </Link>
        </p>
      )}
    </div>
  );
}
