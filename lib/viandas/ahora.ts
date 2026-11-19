import { useSyncExternalStore } from "react";

let leido: number | null = null;
const suscribir = () => () => {};
const instante = () => (leido ??= Date.now());

/** The clock read once on the client; `null` while prerendering (the clock is never read at render time). */
export const useAhora = (): number | null => useSyncExternalStore(suscribir, instante, () => null);
