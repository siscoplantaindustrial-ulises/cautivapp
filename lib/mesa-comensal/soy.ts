import { largoVisible } from "@/convex/_lib/texto";

/**
 * pago-por-items T4 (S2 S3): view logic of the diner's «Soy …» choice. «Soy» is a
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

/** Same bound as the server (`NOMBRE_MAX`): trimmed, not empty, at most 30 visible characters (an emoji counts as 1). Null if it is not valid. */
export function nombreDePersona(texto: string): string | null {
  const n = texto.trim();
  return n === "" || largoVisible(n) > 30 ? null : n;
}
