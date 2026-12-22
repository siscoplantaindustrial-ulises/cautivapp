import { useMemo, useSyncExternalStore } from "react";

/**
 * modo-offline: what the waiter's device keeps, readable without connection. localStorage with an in-memory
 * fallback (private mode or full storage). Every write notifies the screens, and other tabs through `storage`.
 */

const oyentes = new Set<() => void>();
const enMemoria = new Map<string, string>();

/** Copies of server data: they can always be fetched again, so they make room for the comandas when storage is full. */
export const PREFIJO_DATOS = "sinred:datos:";

export function suscribirAlmacen(cb: () => void): () => void {
  oyentes.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    oyentes.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

export function leerClave(clave: string): string | null {
  const memoria = enMemoria.get(clave);
  if (memoria !== undefined) return memoria;
  try {
    return window.localStorage.getItem(clave);
  } catch {
    return null;
  }
}

function borrarPrefijo(prefijo: string) {
  try {
    for (const k of Object.keys(window.localStorage)) if (k.startsWith(prefijo)) window.localStorage.removeItem(k);
  } catch {
    // Without storage there is nothing to clear.
  }
  for (const k of [...enMemoria.keys()]) if (k.startsWith(prefijo)) enMemoria.delete(k);
}

/** Writes (or, with null, deletes) a key. It always stays readable on this page, even if the browser refuses to store it. */
export function guardarClave(clave: string, valor: string | null): void {
  enMemoria.delete(clave);
  try {
    if (valor === null) window.localStorage.removeItem(clave);
    else window.localStorage.setItem(clave, valor);
  } catch {
    if (valor !== null) {
      try {
        if (clave.startsWith(PREFIJO_DATOS)) throw new Error("full");
        borrarPrefijo(PREFIJO_DATOS);
        window.localStorage.setItem(clave, valor);
      } catch {
        enMemoria.set(clave, valor);
      }
    }
  }
  oyentes.forEach((cb) => cb());
}

/** Forgets the copies of server data (sign-out, or another person on this device). The unsent comandas stay. */
export function olvidarDatos() {
  borrarPrefijo(PREFIJO_DATOS);
  oyentes.forEach((cb) => cb());
}

const nada = () => null;

/** The live value of a key; null on the server, without a key and when there is none. */
export function useClave(clave: string | null): string | null {
  return useSyncExternalStore(suscribirAlmacen, () => (clave === null ? null : leerClave(clave)), nada);
}

/** The same, read with `leer` (which must accept null and anything malformed). */
export function useClaveLeida<T>(clave: string | null, leer: (crudo: string | null) => T): T {
  const crudo = useClave(clave);
  return useMemo(() => leer(crudo), [crudo, leer]);
}
