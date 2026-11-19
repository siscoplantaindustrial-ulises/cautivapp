"use client";

import Link from "next/link";
import { formatearPesos } from "@/lib/carta/dinero";
import { RUTA_CARRITO } from "@/lib/takeaway/rutas";
import { cantidadTotal, totalCarrito } from "@/lib/takeaway/carrito";
import { useCarrito } from "./use-carrito";

/** S2: shortcut to the cart; only shown when it has something in it. */
export function BotonPedido() {
  const { carrito } = useCarrito();
  if (carrito.length === 0) return null;
  const n = cantidadTotal(carrito);
  return (
    <Link
      href={RUTA_CARRITO}
      className="sticky bottom-24 z-20 flex min-h-12 items-center justify-between gap-3 rounded-lg bg-primary px-4 font-semibold text-on-primary shadow-lg"
    >
      <span>
        Ver pedido · {n} {n === 1 ? "producto" : "productos"}
      </span>
      <span className="cifras">{formatearPesos(totalCarrito(carrito))}</span>
    </Link>
  );
}
