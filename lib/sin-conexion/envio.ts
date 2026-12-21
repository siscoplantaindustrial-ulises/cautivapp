import { esRechazoDelServidor } from "@/lib/comandas/comanda";
import {
  confirmarApertura,
  enviables,
  marcarIntentado,
  quitar,
  rechazar,
  sumarFallo,
  type AperturaPendiente,
  type Cola,
  type ComandaPendiente,
} from "./cola";

/** modo-offline: what empties the queue needs from the outside (the store and the two mutations). */
export interface Puertos {
  leer(): Cola;
  guardar(c: Cola): void;
  abrir(p: AperturaPendiente): Promise<{ sessionId: string }>;
  enviar(p: ComandaPendiente): Promise<unknown>;
  mensaje(e: unknown): string;
  /** The table got its real session: what was being loaded for it moves along. */
  alAbrir(p: AperturaPendiente, sessionId: string): void;
  /** The table did not open: what was being loaded for it must not be lost. */
  alRechazarApertura(p: AperturaPendiente, error: string): void;
}

function codigo(e: unknown): unknown {
  const data = (e as { data?: unknown }).data;
  return typeof data === "object" && data !== null ? (data as { code?: unknown }).code : undefined;
}

/** Only a business answer is a rejection. A session still being restored says nothing about the comanda. */
export const esRechazoDefinitivo = (e: unknown): boolean => esRechazoDelServidor(e) && codigo(e) !== "UNAUTHENTICATED" && codigo(e) !== "INTERNAL";

/**
 * One pass over the queue, oldest first and one at a time (the kitchen gets them in the order they were taken).
 * It re-reads the queue on every step, so what is added meanwhile also goes out. Returns whether something is
 * left to retry later.
 */
export async function vaciarCola(p: Puertos): Promise<"listo" | "queda"> {
  const probadas = new Set<string>();
  let queda = false;
  for (;;) {
    const actual = enviables(p.leer()).find((x) => !probadas.has(x.clave));
    if (actual === undefined) return queda ? "queda" : "listo";
    probadas.add(actual.clave);
    // Stored before the call: from here on it may be on the server, whatever happens to this page.
    p.guardar(marcarIntentado(p.leer(), actual.clave));
    try {
      if (actual.tipo === "apertura") {
        const { sessionId } = await p.abrir(actual);
        p.alAbrir(actual, sessionId);
        p.guardar(confirmarApertura(p.leer(), actual.clave, sessionId));
      } else {
        await p.enviar(actual);
        p.guardar(quitar(p.leer(), actual.clave));
      }
    } catch (e) {
      if (esRechazoDefinitivo(e)) {
        const error = p.mensaje(e);
        p.guardar(rechazar(p.leer(), actual.clave, error));
        if (actual.tipo === "apertura") p.alRechazarApertura(actual, error);
        continue;
      }
      queda = true;
      if (codigo(e) === "UNAUTHENTICATED") return "queda";
      p.guardar(sumarFallo(p.leer(), actual.clave, p.mensaje(e)));
    }
  }
}
