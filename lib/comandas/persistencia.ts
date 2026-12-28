/** comandas-mozo T4: the comanda survives a reload (S8/S11): items and an unconfirmed send key. */

import { COMANDA_VACIA, type Comanda, type ItemComanda, type LibreComanda } from "./comanda";

export const claveAlmacen = (sessionId: string) => `comanda:${sessionId}`;

export const serializarComanda = (c: Comanda): string => JSON.stringify(c);

const esTexto = (x: unknown): x is string => typeof x === "string";

function esPersona(x: unknown): boolean {
  if (x === undefined) return true;
  if (typeof x !== "object" || x === null) return false;
  const p = x as Record<string, unknown>;
  return esTexto(p.nombre) && (p.id === undefined || esTexto(p.id));
}

export function esItem(x: unknown): x is ItemComanda {
  if (typeof x !== "object" || x === null) return false;
  const i = x as Record<string, unknown>;
  return (
    esTexto(i.id) &&
    esTexto(i.productId) &&
    esTexto(i.nombre) &&
    esTexto(i.notas) &&
    esPersona(i.persona) &&
    (i.porLaLibre === undefined || typeof i.porLaLibre === "boolean") &&
    (i.media === undefined || typeof i.media === "boolean") &&
    typeof i.cantidad === "number" &&
    Array.isArray(i.opciones) &&
    i.opciones.every(esTexto) &&
    Array.isArray(i.variantes) &&
    i.variantes.every(esTexto)
  );
}

export function esLibre(x: unknown): x is LibreComanda {
  if (typeof x !== "object" || x === null) return false;
  const l = x as Record<string, unknown>;
  return esTexto(l.id) && esTexto(l.promoId) && esTexto(l.nombre) && esPersona(l.persona) && typeof l.precio === "number" && typeof l.cantidad === "number";
}

/** Reads a stored comanda; anything missing or malformed reads as an empty one. */
export function leerComanda(raw: string | null): Comanda {
  if (raw === null) return COMANDA_VACIA;
  try {
    const d: unknown = JSON.parse(raw);
    if (typeof d !== "object" || d === null) return COMANDA_VACIA;
    const { items, clave, libres } = d as { items?: unknown; clave?: unknown; libres?: unknown };
    if (!Array.isArray(items) || !items.every(esItem)) return COMANDA_VACIA;
    if (clave !== null && !esTexto(clave)) return COMANDA_VACIA;
    if (libres !== undefined && (!Array.isArray(libres) || !libres.every(esLibre))) return COMANDA_VACIA;
    return { items, clave, ...(libres === undefined ? {} : { libres }) };
  } catch {
    return COMANDA_VACIA;
  }
}
