"use client";

import Link from "next/link";
import { useState } from "react";
import { nombreMedia, precioMedia } from "@/convex/_lib/precio";
import { formatearPesos } from "@/lib/carta/dinero";
import { RUTA_CARRITO } from "@/lib/takeaway/rutas";
import { NOTAS_MAX, CANTIDAD_MAX, largoNotas, recortarNotas } from "@/lib/takeaway/carrito";
import { campo } from "@/components/acceso/estilos";
import { botonAgregar, botonCantidad } from "./estilos";
import { useCarrito } from "./use-carrito";

/** S2: notes, quantity and "Agregar al pedido" for the plato on screen (variants are chosen above). */
export function AgregarAlCarrito({
  productId,
  nombre,
  opciones,
  variantes,
  precioUnitario: precioEntero,
  mediaPorcion,
}: {
  productId: string;
  nombre: string;
  opciones: string[];
  variantes: string[];
  /** Server price for the current selection; null while it is not known or the selection is incomplete. */
  precioUnitario: number | null;
  /** The dish can be ordered as half a portion. */
  mediaPorcion: boolean;
}) {
  const { agregar } = useCarrito();
  const [notas, setNotas] = useState("");
  const [cantidad, setCantidad] = useState(1);
  const [agregado, setAgregado] = useState(false);
  const [quiereMedia, setQuiereMedia] = useState(false);
  const media = mediaPorcion && quiereMedia;
  const precioUnitario = media && precioEntero !== null ? precioMedia(precioEntero) : precioEntero;

  return (
    <div className="flex flex-col gap-4">
      {mediaPorcion && (
        <label className="flex min-h-12 items-center gap-3 font-sans font-semibold">
          <input type="checkbox" className="size-5 accent-primary" checked={quiereMedia} onChange={(e) => setQuiereMedia(e.target.checked)} />
          Media porción
          <span className="text-sm font-normal text-text-muted">Mitad de precio</span>
        </label>
      )}
      <label className="flex flex-col gap-2">
        <span className="font-sans font-semibold">Notas para la cocina</span>
        <textarea
          value={notas}
          rows={2}
          onChange={(e) => setNotas(recortarNotas(e.target.value))}
          placeholder="Ej.: sin cebolla"
          className={`${campo} py-2`}
        />
        <span className="cifras self-end text-xs text-text-muted">
          {largoNotas(notas)}/{NOTAS_MAX}
        </span>
      </label>
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-1" role="group" aria-label="Cantidad">
          <button
            type="button"
            aria-label="Menos"
            disabled={cantidad <= 1}
            onClick={() => setCantidad((c) => c - 1)}
            className={botonCantidad}
          >
            −
          </button>
          <span className="cifras w-8 text-center text-xl font-bold" aria-live="polite">
            {cantidad}
          </span>
          <button
            type="button"
            aria-label="Más"
            disabled={cantidad >= CANTIDAD_MAX}
            onClick={() => setCantidad((c) => c + 1)}
            className={botonCantidad}
          >
            +
          </button>
        </div>
        <button
          type="button"
          disabled={precioUnitario === null}
          onClick={() => {
            if (precioUnitario === null) return;
            agregar({ productId, nombre: media ? nombreMedia(nombre) : nombre, opciones, variantes, precioUnitario, notas, cantidad, ...(media ? { media: true } : {}) });
            setAgregado(true);
            setNotas("");
            setCantidad(1);
            setQuiereMedia(false);
          }}
          className={`${botonAgregar} flex-1`}
        >
          Agregar al pedido{precioUnitario !== null && ` · ${formatearPesos(precioUnitario * cantidad)}`}
          <span aria-hidden="true">→</span>
        </button>
      </div>
      {agregado && (
        <p role="status" className="text-sm">
          Agregado al pedido.{" "}
          <Link href={RUTA_CARRITO} className="font-semibold text-primary underline underline-offset-4">
            Ver pedido
          </Link>
        </p>
      )}
    </div>
  );
}
