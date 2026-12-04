import type { Cuenta } from "@/convex/_lib/cuenta";
import { largoVisible } from "@/convex/_lib/texto";
import { itemsAsignables } from "@/lib/cuenta/cuenta";

/**
 * pago-por-items T4 (S2 S3): view logic of the diner's «Soy …» choice and of claiming or sharing an item. «Soy» is a
 * convenience kept on this device per access (it preselects the name when claiming and in "Pagar lo mío"); it is never
 * sent as an identity: the server only gets the person id of each action.
 */

export type AlmacenSoy = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export const claveSoy = (qrId: string): string => `cautivapp.soy.${qrId}`;

export function leerSoy(a: AlmacenSoy, qrId: string): string | null {
  try {
    return a.getItem(claveSoy(qrId));
  } catch {
    return null;
  }
}

export function guardarSoy(a: AlmacenSoy, qrId: string, personaId: string): void {
  try {
    a.setItem(claveSoy(qrId), personaId);
  } catch {
    /* storage unavailable: the choice is simply not remembered */
  }
}

export function borrarSoy(a: AlmacenSoy, qrId: string): void {
  try {
    a.removeItem(claveSoy(qrId));
  } catch {
    /* nothing to forget */
  }
}

/** The stored choice only counts while that person is still on the table. */
export const soyVigente = (soy: string | null, personas: readonly { id: string }[]): string | null =>
  soy !== null && personas.some((p) => p.id === soy) ? soy : null;

/** What a tap on a person does to an item: adds the person if it is not on it, removes it if it is. */
export const accionDeReclamo = (asignadas: readonly string[], personaId: string): "sumar" | "quitar" => (asignadas.includes(personaId) ? "quitar" : "sumar");

export type VistaReclamo = { puedeCambiar: boolean; esMio: boolean; personaIds: string[] };

/** S3: can the people of this item change, who is on it, and is it «mine». Paid, in process or partly taken = locked. */
export function vistaDeReclamo(c: Cuenta, itemId: string, soy: string | null): VistaReclamo {
  const i = itemsAsignables(c).find((x) => x.itemId === itemId);
  if (i === undefined) return { puedeCambiar: false, esMio: false, personaIds: [] };
  return { puedeCambiar: !i.bloqueado, esMio: soy !== null && i.personaIds.includes(soy), personaIds: i.personaIds };
}

export type Dueno = "mio" | "mesa" | "otros";

/** Who the item is for, from my side: mine (even if shared with others), nobody in particular (the table's), or only other people. */
export const duenoDeItem = (v: Pick<VistaReclamo, "esMio" | "personaIds">): Dueno => (v.esMio ? "mio" : v.personaIds.length === 0 ? "mesa" : "otros");

/** What tapping «Es mío» / «Es de la mesa» does: null when it is already the pressed option or does not apply (only others have it). */
export function accionDeSegmento(dueno: Dueno, toque: "mio" | "mesa"): "sumar" | "quitar" | null {
  if (toque === "mio") return dueno === "mio" ? null : "sumar";
  return dueno === "mio" ? "quitar" : null;
}

/** Same bound as the server (`NOMBRE_MAX`): trimmed, not empty, at most 30 visible characters (an emoji counts as 1). Null if it is not valid. */
export function nombreDePersona(texto: string): string | null {
  const n = texto.trim();
  return n === "" || largoVisible(n) > 30 ? null : n;
}
