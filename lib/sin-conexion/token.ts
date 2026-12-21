/**
 * modo-offline: the Convex token is short lived and Clerk needs the network to renew it. Convex reads a `null`
 * token as "signed out" and never asks again, so a drop longer than the token's life threw the waiter out of the
 * screen until a reload. Without network the answer is not "no": it waits and asks again.
 */

/** A 4xx from Clerk is an answer (session ended, no template); a timeout, a 5xx or no network is not. */
export function esRespuestaDefinitiva(e: unknown): boolean {
  const status = typeof e === "object" && e !== null ? (e as { status?: unknown }).status : undefined;
  return typeof status === "number" && status >= 400 && status < 500 && status !== 408 && status !== 429;
}

export async function tokenConPaciencia(
  pedir: () => Promise<string | null>,
  { enLinea, esperar }: { enLinea: () => boolean; esperar: (intento: number) => Promise<void> },
): Promise<string | null> {
  for (let intento = 0; ; intento++) {
    try {
      const token = await pedir();
      if (token !== null || enLinea()) return token;
    } catch (e) {
      if (esRespuestaDefinitiva(e)) return null;
    }
    await esperar(intento);
  }
}

const ESPERA_MAX_MS = 10_000;
export const esperaMs = (intento: number): number => Math.min(ESPERA_MAX_MS, 1000 * 2 ** Math.min(intento, 10));

/** Waits its turn, or less if the browser says the network is back. */
export function esperarRed(intento: number): Promise<void> {
  return new Promise((listo) => {
    const fin = () => {
      window.clearTimeout(id);
      window.removeEventListener("online", fin);
      listo();
    };
    const id = window.setTimeout(fin, esperaMs(intento));
    window.addEventListener("online", fin);
  });
}
