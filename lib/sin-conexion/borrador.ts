import type { Comanda, ItemComanda, LibreComanda, PersonaDeItem } from "@/lib/comandas/comanda";
import { claveAlmacen, leerComanda, serializarComanda } from "@/lib/comandas/persistencia";
import { guardarClave, leerClave } from "./almacen";

/** The comanda being loaded for a session, as stored on the device. */
export const borradorDe = (sessionId: string): Comanda => leerComanda(leerClave(claveAlmacen(sessionId)));

export function guardarBorrador(sessionId: string, c: Comanda): void {
  const vacia = c.items.length === 0 && (c.libres ?? []).length === 0 && c.clave === null;
  guardarClave(claveAlmacen(sessionId), vacia ? null : serializarComanda(c));
}

/** A person id belongs to one session: on another one only the name is right (the server reuses or creates it). */
function soloNombre<T extends { persona?: PersonaDeItem }>(x: T): T {
  return x.persona === undefined ? x : { ...x, persona: { nombre: x.persona.nombre } };
}

/** Adds lines back to a comanda, after the ones already there. */
export function sumarLineas(c: Comanda, items: readonly ItemComanda[], libres: readonly LibreComanda[], mismaSesion: boolean): Comanda {
  const i = mismaSesion ? items : items.map(soloNombre);
  const l = [...(c.libres ?? []), ...(mismaSesion ? libres : libres.map(soloNombre))];
  return { items: [...c.items, ...i], clave: null, ...(l.length > 0 ? { libres: l } : {}) };
}

/** Moves what was being loaded for a table opened on the device to the session the server gave it. */
export function moverBorrador(desde: string, hacia: string): void {
  const c = borradorDe(desde);
  if (c.items.length === 0 && (c.libres ?? []).length === 0) return;
  guardarBorrador(hacia, sumarLineas(borradorDe(hacia), c.items, c.libres ?? [], false));
  guardarClave(claveAlmacen(desde), null);
}
