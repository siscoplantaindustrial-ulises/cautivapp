/**
 * comandas-mozo (agilidad): "Otra" on one item and "Repetir la última ronda". Repeating only fills the
 * comanda: the waiter still reviews and sends it, and the server prices and validates it as any other.
 */

import { nombreSinMedia } from "@/convex/_lib/precio";
import { agregarItem, type Comanda, type PersonaDeItem } from "./comanda";

/** What `comandas:mesa` tells about an item, as far as repeating it needs. */
export interface ItemRepetible {
  orderId: string;
  /** null on the libre charge and on an "ítem comodín": they are not carta products and have their own buttons. */
  productId: string | null;
  opciones: string[];
  nombre: string;
  variantes: string[];
  cantidad: number;
  /** Absent on a copy stored on the device by an earlier version. */
  media?: boolean;
  notas: string | null;
  anulado: boolean;
  personaId: string | null;
  libre: { rol: string } | null;
}

/** Also false for a copy stored on the device by a version that did not bring the product yet (modo-offline). */
export const sePuedeRepetir = (i: ItemRepetible): boolean => typeof i.productId === "string" && !i.anulado;

/** The items of the table's last send that still has something to repeat (`items` come in send order). */
export function ultimaRonda<T extends ItemRepetible>(items: readonly T[]): T[] {
  const ultima = items.filter(sePuedeRepetir).at(-1);
  return ultima === undefined ? [] : items.filter((i) => i.orderId === ultima.orderId && sePuedeRepetir(i));
}

/**
 * Adds the items to the comanda, for the same person and with the same options and note. What is sold out
 * or no longer on the carta is left out and named in `sinSumar`, so it never goes unnoticed.
 */
export function repetirItems(
  comanda: Comanda,
  items: readonly ItemRepetible[],
  disponibles: ReadonlySet<string>,
  personas: readonly PersonaDeItem[],
): { comanda: Comanda; sinSumar: string[] } {
  let c = comanda;
  const sinSumar: string[] = [];
  for (const i of items) {
    if (i.productId === null || !sePuedeRepetir(i)) continue;
    if (!disponibles.has(i.productId)) {
      sinSumar.push(i.nombre);
      continue;
    }
    const persona = i.personaId === null ? undefined : personas.find((p) => p.id === i.personaId);
    c = agregarItem(c, {
      productId: i.productId,
      nombre: i.media === true ? nombreSinMedia(i.nombre) : i.nombre,
      opciones: i.opciones,
      variantes: i.variantes,
      cantidad: i.cantidad,
      notas: i.notas ?? "",
      ...(persona ? { persona } : {}),
      ...(i.libre?.rol === "porLaLibre" ? { porLaLibre: true } : {}),
      ...(i.media === true ? { media: true } : {}),
    });
  }
  return { comanda: c, sinSumar };
}
