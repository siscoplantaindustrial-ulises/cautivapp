/**
 * El código de la mesa se guarda hasheado en el servidor: solo se ve al abrir o regenerar.
 * Para que siga visible en el celular del mozo se recuerda acá, por sesión.
 */
export interface Almacen {
  getItem(clave: string): string | null;
  setItem(clave: string, valor: string): void;
  removeItem(clave: string): void;
}

export const claveCodigo = (sessionId: string) => `mozo.mesa.codigo.${sessionId}`;

export function leerCodigo(almacen: Almacen | null, sessionId: string): string | null {
  try {
    const v = almacen?.getItem(claveCodigo(sessionId)) ?? null;
    return v !== null && /^\d{6}$/.test(v) ? v : null;
  } catch {
    return null;
  }
}

export function guardarCodigo(almacen: Almacen | null, sessionId: string, codigo: string): void {
  try {
    almacen?.setItem(claveCodigo(sessionId), codigo);
  } catch {
    /* sin almacenamiento: se ve hasta recargar */
  }
}

export function borrarCodigo(almacen: Almacen | null, sessionId: string): void {
  try {
    almacen?.removeItem(claveCodigo(sessionId));
  } catch {
    /* nada que borrar */
  }
}
