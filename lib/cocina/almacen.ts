import { useCallback, useSyncExternalStore } from "react";

const oyentes = new Set<() => void>();

function suscribir(cb: () => void) {
  oyentes.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    oyentes.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

function leer(clave: string): string | null {
  try {
    return window.localStorage.getItem(clave);
  } catch {
    return null;
  }
}

/** Valor de localStorage por dispositivo (null en el servidor y si no hay). */
export function useAlmacenado(clave: string): [string | null, (valor: string) => void] {
  const valor = useSyncExternalStore(
    suscribir,
    () => leer(clave),
    () => null,
  );
  const guardar = useCallback(
    (nuevo: string) => {
      try {
        window.localStorage.setItem(clave, nuevo);
      } catch {
        /* sin almacenamiento: la elección vale hasta recargar */
      }
      oyentes.forEach((cb) => cb());
    },
    [clave],
  );
  return [valor, guardar];
}
