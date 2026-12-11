/**
 * promo-libre T3 (S2-S4, ADR-013): the libre in the waiter's comanda. The libre is loaded for N people (L3a, L3b) and an eligible
 * product can go "por la libre" (S2: off by default, the waiter turns it on). Pure state over `Comanda`, same locking and
 * persistence as the items (the send key freezes everything).
 */

import { CANTIDAD_MAX } from "@/lib/takeaway/carrito";
import { cubre } from "@/convex/_lib/promos";
import type { Comanda, ItemComanda, LibreComanda, PersonaDeItem } from "./comanda";

/** A libre open now, as `comandas:mesa` returns it (`libres`). */
export interface LibreActiva {
  promoId: string;
  nombre: string;
  /** Price per person, in cents. */
  valor: number;
  alcance: "producto" | "categoria" | "cuenta";
  productIds?: readonly string[];
  categoryIds?: readonly string[];
}

const bloqueada = (c: Comanda) => c.clave !== null;
const libresDe = (c: Comanda) => c.libres ?? [];
const mismaPersona = (a?: PersonaDeItem, b?: PersonaDeItem) => (a === undefined ? "" : (a.id ?? a.nombre.trim().toLowerCase())) === (b === undefined ? "" : (b.id ?? b.nombre.trim().toLowerCase()));
const sinMarca = (i: ItemComanda): ItemComanda => {
  const sin = { ...i };
  delete sin.porLaLibre;
  return sin;
};
const acotar = (n: number) => Math.min(CANTIDAD_MAX, Math.max(1, n));
const idNuevo = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("");

/** L3b: loads the libre for `cantidad` people; the same promo for the same person adds up. */
export function agregarLibre(c: Comanda, libre: Omit<LibreComanda, "id">): Comanda {
  if (bloqueada(c)) return c;
  const igual = libresDe(c).find((l) => l.promoId === libre.promoId && mismaPersona(l.persona, libre.persona));
  if (igual !== undefined) return cambiarCantidadLibre(c, igual.id, libre.cantidad);
  return { ...c, libres: [...libresDe(c), { ...libre, cantidad: acotar(libre.cantidad), id: idNuevo() }] };
}

/** Quantity (people) stays within 1–99, like any item. */
export function cambiarCantidadLibre(c: Comanda, id: string, delta: number): Comanda {
  if (bloqueada(c)) return c;
  return { ...c, libres: libresDe(c).map((l) => (l.id === id ? { ...l, cantidad: acotar(l.cantidad + delta) } : l)) };
}

/**
 * Removes a libre of the comanda. `libreEnMesa`: the table already has a live libre item. With neither that nor another libre in the
 * comanda, no item can go "por la libre" any more, so the marks are cleared (the server would reject them).
 */
export function quitarLibre(c: Comanda, id: string, libreEnMesa: boolean): Comanda {
  if (bloqueada(c)) return c;
  const libres = libresDe(c).filter((l) => l.id !== id);
  return { ...c, libres, items: libreEnMesa || libres.length > 0 ? c.items : c.items.map(sinMarca) };
}

/** S2: turns "Va por la libre" on or off for one item. Off by default: an item is only marked when the waiter does it. */
export function alternarPorLaLibre(c: Comanda, id: string): Comanda {
  if (bloqueada(c)) return c;
  return { ...c, items: c.items.map((i) => (i.id !== id ? i : i.porLaLibre === true ? sinMarca(i) : { ...i, porLaLibre: true })) };
}

/**
 * S2 L2: the toggle is offered only on a product that some open libre covers, and only when the table has a live libre item or the
 * comanda carries one (`hayLibre`).
 */
export function puedeIrPorLaLibre(libres: readonly LibreActiva[], productId: string, categoryId: string, hayLibre: boolean): boolean {
  return hayLibre && libres.some((l) => cubre({ alcance: l.alcance, productIds: l.productIds as string[] | undefined, categoryIds: l.categoryIds as string[] | undefined }, productId, categoryId));
}

/**
 * Whether the "Va por la libre" toggle is shown for a line: always when it is already marked (the waiter can always take the mark off,
 * it is never cleared silently because that would change the price), otherwise only where `puedeIrPorLaLibre` allows turning it on.
 */
export function puedeAlternarPorLaLibre(item: Pick<ItemComanda, "porLaLibre">, libres: readonly LibreActiva[], productId: string, categoryId: string, hayLibre: boolean): boolean {
  return item.porLaLibre === true || puedeIrPorLaLibre(libres, productId, categoryId, hayLibre);
}

/** The `libres` argument of `comandas:enviar`. */
export function libresDelEnvio(c: Comanda) {
  return libresDe(c).map((l) => ({
    promoId: l.promoId,
    cantidad: l.cantidad,
    ...(l.persona === undefined ? {} : { persona: l.persona.id !== undefined ? { id: l.persona.id } : { nombre: l.persona.nombre } }),
  }));
}
