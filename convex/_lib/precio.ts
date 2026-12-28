import { accessError } from "./errors";

/** Media porción: half of the whole unit price (base + options), rounded to the cent. */
export const precioMedia = (total: number) => Math.round(total / 2);
const SUFIJO_MEDIA = " (media porción)";
/** The name a half portion is stored and shown with, so kitchen, bill and receipt tell it apart. */
export const nombreMedia = (nombre: string) => `${nombre}${SUFIJO_MEDIA}`;
/** The dish name of a stored half portion (to load it again). */
export const nombreSinMedia = (nombre: string) => (nombre.endsWith(SUFIJO_MEDIA) ? nombre.slice(0, -SUFIJO_MEDIA.length) : nombre);

/** A variant group as far as pricing is concerned. Ids are compared as strings. */
export interface GrupoPrecio {
  _id: string;
  obligatorio: boolean;
  minimo: number;
  maximo: number;
  opciones: { _id: string; precioAdicional: number; activa: boolean }[];
}

/**
 * R3 (carta-publica): the single price rule of a product, used by the public carta and,
 * later, by the pedido. Total = base price + every chosen option's `precioAdicional`.
 * Throws INVALID_INPUT for an unknown, inactive or repeated option, or more options than
 * a group's `maximo`. `completa` is false while any group's minimum is unmet: `minimo`,
 * or at least one option when the group is `obligatorio`.
 */
export function calcularPrecio(
  precioBase: number,
  grupos: readonly GrupoPrecio[],
  seleccion: readonly string[],
): { total: number; completa: boolean } {
  if (new Set(seleccion).size !== seleccion.length) throw accessError("INVALID_INPUT");
  let total = precioBase;
  const elegidas = new Set<string>(seleccion);
  let usadas = 0;
  let completa = true;
  for (const grupo of grupos) {
    let cantidad = 0;
    for (const opcion of grupo.opciones) {
      if (!elegidas.has(opcion._id)) continue;
      if (!opcion.activa) throw accessError("INVALID_INPUT");
      cantidad += 1;
      total += opcion.precioAdicional;
    }
    if (cantidad > grupo.maximo) throw accessError("INVALID_INPUT");
    const requeridas = grupo.obligatorio ? Math.max(grupo.minimo, 1) : grupo.minimo;
    if (cantidad < requeridas) completa = false;
    usadas += cantidad;
  }
  if (usadas !== seleccion.length) throw accessError("INVALID_INPUT");
  return { total, completa };
}
