"use client";

import Link from "next/link";
import { formatearPesos } from "@/lib/carta/dinero";
import { RUTA_CARRITO } from "@/lib/takeaway/rutas";
import { cantidadTotal, totalCarrito } from "@/lib/takeaway/carrito";
import { botonPrincipal } from "@/components/pagina-aviso";
import { useCarrito } from "./use-carrito";

/** S2: shortcut to the cart; only shown when it has something in it. A cream paper panel above the bottom bar. */
export function BotonPedido() {
  const { carrito } = useCarrito();
  if (carrito.length === 0) return null;
  const n = cantidadTotal(carrito);
  const productos = `${n} ${n === 1 ? "producto" : "productos"}`;
  const total = formatearPesos(totalCarrito(carrito));
  // The whole panel is one link with the same accessible name as before the redesign (rediseno-ui S2).
  return (
    <Link
      href={RUTA_CARRITO}
      aria-label={`Ver pedido · ${productos} ${total}`}
      className="papel sticky bottom-24 z-20 lg:bottom-4 lg:ml-auto lg:w-full lg:max-w-md flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-primary/30 p-4 shadow-lg"
    >
      <span className="flex flex-col">
        <span className="rotulo">{productos}</span>
        <span className="cifras font-sans text-2xl font-bold text-primary">{total}</span>
      </span>
      <span className={`${botonPrincipal} grow sm:grow-0`}>
        Ver pedido
        <span aria-hidden="true">→</span>
      </span>
    </Link>
  );
}
