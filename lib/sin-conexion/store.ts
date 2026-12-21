import { guardarClave, leerClave, suscribirAlmacen, useClaveLeida } from "./almacen";
import { sumarLineas, borradorDe, guardarBorrador } from "./borrador";
import { CLAVE_COLA, encolar, leerCola, quitar, type Cola, type ComandaPendiente, type Pendiente } from "./cola";

/** The queue of this device (shared by its tabs). */
export const colaGuardada = (): Cola => leerCola(leerClave(CLAVE_COLA));
export const guardarCola = (c: Cola): void => guardarClave(CLAVE_COLA, c.length === 0 ? null : JSON.stringify(c));
export const actualizarCola = (f: (c: Cola) => Cola): void => guardarCola(f(colaGuardada()));
export const useCola = (): Cola => useClaveLeida(CLAVE_COLA, leerCola);

export type Resultado = { tipo: "confirmada" } | { tipo: "en_cola" } | { tipo: "rechazada"; error: string };

/**
 * Queues it (stored before anything else) and waits at most `ms` for the server. With connection the waiter sees
 * the same answer as always; without it, or if it takes too long, they go on and it goes out by itself.
 */
export function encolarYEsperar(p: Pendiente, ms: number): Promise<Resultado> {
  actualizarCola((c) => encolar(c, p));
  if (ms <= 0) return Promise.resolve({ tipo: "en_cola" });
  return new Promise((resolver) => {
    const fin = (r: Resultado) => {
      window.clearTimeout(id);
      dejar();
      resolver(r);
    };
    const mirar = () => {
      const actual = colaGuardada().find((x) => x.clave === p.clave);
      if (actual === undefined) fin({ tipo: "confirmada" });
      else if (actual.estado === "rechazada") fin({ tipo: "rechazada", error: actual.error ?? "" });
    };
    const id = window.setTimeout(() => fin({ tipo: "en_cola" }), ms);
    const dejar = suscribirAlmacen(mirar);
  });
}

/** Takes a comanda out of the queue and puts it back on the table's comanda, to edit it. Only for `sePuedeCorregir`. */
export function devolverAComanda(p: ComandaPendiente, sessionId: string): void {
  guardarBorrador(sessionId, sumarLineas(borradorDe(sessionId), p.items, p.libres, p.sessionId === sessionId));
  actualizarCola((c) => quitar(c, p.clave));
}
