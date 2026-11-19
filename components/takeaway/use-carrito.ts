"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { CLAVE_CARRITO, escribirCarrito, leerCarrito } from "@/lib/takeaway/almacen";
import { agregar, cambiarCantidad, quitar, type Carrito, type NuevaLinea } from "@/lib/takeaway/carrito";

const EVENTO = "takeaway:carrito-cambio";

function leerCrudo(): string | null {
  try {
    return window.localStorage.getItem(CLAVE_CARRITO);
  } catch {
    return null;
  }
}

function suscribir(avisar: () => void) {
  window.addEventListener("storage", avisar);
  window.addEventListener(EVENTO, avisar);
  return () => {
    window.removeEventListener("storage", avisar);
    window.removeEventListener(EVENTO, avisar);
  };
}

function escribir(carrito: Carrito) {
  try {
    window.localStorage.setItem(CLAVE_CARRITO, escribirCarrito(carrito));
  } catch {
    // Storage blocked (private mode): the cart just won't persist.
  }
  window.dispatchEvent(new Event(EVENTO));
}

/** S2: the cart, persisted in localStorage and shared between the carta, the plato and /pedir. */
export function useCarrito() {
  const crudo = useSyncExternalStore(suscribir, leerCrudo, () => null);
  const carrito = useMemo(() => leerCarrito(crudo), [crudo]);
  const aplicar = useCallback((f: (c: Carrito) => Carrito) => escribir(f(leerCarrito(leerCrudo()))), []);
  return {
    carrito,
    agregar: (l: NuevaLinea) => aplicar((c) => agregar(c, l)),
    cambiarCantidad: (id: string, n: number) => aplicar((c) => cambiarCantidad(c, id, n)),
    quitar: (id: string) => aplicar((c) => quitar(c, id)),
    vaciar: () => aplicar(() => []),
  };
}
