import { PREFIJO_DATOS } from "./almacen";

/** modo-offline: who was using the waiter's screens on this device. It only draws them; the server still authorizes every call. */
export interface AccesoGuardado {
  userId: string;
  nombre: string;
  email: string;
  rolNombre: string | null;
  permisos: string[];
}

/** Under the data prefix: signing out forgets it with the rest. */
export const CLAVE_ACCESO = `${PREFIJO_DATOS}acceso`;
export const CLAVE_ULTIMA = `${PREFIJO_DATOS}ultima-conexion`;
/** Without a connection for longer than a shift, the device asks to sign in again. */
export const VIGENCIA_MS = 24 * 60 * 60_000;

export function leerAcceso(crudo: string | null): AccesoGuardado | null {
  if (crudo === null) return null;
  try {
    const a = JSON.parse(crudo) as Partial<Record<keyof AccesoGuardado, unknown>> | null;
    if (a === null || typeof a !== "object") return null;
    if (typeof a.userId !== "string" || typeof a.nombre !== "string" || typeof a.email !== "string") return null;
    if (a.rolNombre !== null && typeof a.rolNombre !== "string") return null;
    if (!Array.isArray(a.permisos) || !a.permisos.every((p) => typeof p === "string")) return null;
    return { userId: a.userId, nombre: a.nombre, email: a.email, rolNombre: a.rolNombre, permisos: a.permisos };
  } catch {
    return null;
  }
}

export function leerUltima(crudo: string | null): number | null {
  const n = crudo === null ? NaN : Number(crudo);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** A clock moved back does not extend it either. */
export const accesoVigente = (ultima: number | null, ahora: number): boolean => ultima !== null && Math.abs(ahora - ultima) < VIGENCIA_MS;
