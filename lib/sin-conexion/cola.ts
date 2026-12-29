/**
 * modo-offline: the waiter's queue of what the server has not confirmed yet (table openings and comandas).
 * Pure logic over an immutable list, oldest first. An entry leaves only when the server confirms it or the
 * waiter takes it out, and it always travels with the same key, so a retry never duplicates.
 */

import { esItem, esLibre } from "@/lib/comandas/persistencia";
import type { ItemComanda, LibreComanda } from "@/lib/comandas/comanda";

export const CLAVE_COLA = "sinred:cola";

/**
 * - `pendiente`: goes out by itself with connection.
 * - `rechazada`: the server said no and stored nothing: it can be corrected and sent again.
 * - `fallida`: tried many times without an answer that settles it; only a retry with the same key is safe.
 */
export type EstadoPendiente = "pendiente" | "rechazada" | "fallida";

interface Base {
  clave: string;
  mesaId: string;
  numero: number;
  /** Device clock, when the waiter confirmed it. */
  creadoEn: number;
  /** It was handed to the server at least once: it may be stored there even if nobody confirmed it. */
  intentado: boolean;
  intentos: number;
  estado: EstadoPendiente;
  error: string | null;
}

export interface AperturaPendiente extends Base {
  tipo: "apertura";
  /** Null: the waiter opened the table without saying how many they are. */
  comensales: number | null;
  referencia: string;
  reservaId: string | null;
}

export interface ComandaPendiente extends Base {
  tipo: "comanda";
  /** The table session it was loaded for; `local:<clave>` while the opening of the table is also waiting. */
  sessionId: string;
  items: ItemComanda[];
  libres: LibreComanda[];
}

export type Pendiente = AperturaPendiente | ComandaPendiente;
export type Cola = readonly Pendiente[];

export const COLA_VACIA: Cola = [];
/** Failed answers (with connection) before the queue stops insisting by itself. */
export const INTENTOS_MAX = 5;

const LOCAL = "local:";
export const sesionLocal = (claveApertura: string) => `${LOCAL}${claveApertura}`;
export const esSesionLocal = (sessionId: string) => sessionId.startsWith(LOCAL);

const nueva = { intentado: false, intentos: 0, estado: "pendiente", error: null } as const;

export const nuevaApertura = (a: Pick<AperturaPendiente, "clave" | "mesaId" | "numero" | "creadoEn" | "comensales" | "referencia" | "reservaId">): AperturaPendiente => ({ tipo: "apertura", ...nueva, ...a });
export const nuevaComanda = (c: Pick<ComandaPendiente, "clave" | "mesaId" | "numero" | "creadoEn" | "sessionId" | "items" | "libres">): ComandaPendiente => ({ tipo: "comanda", ...nueva, ...c });

const ESTADOS: readonly unknown[] = ["pendiente", "rechazada", "fallida"];

function esPendiente(x: unknown): x is Pendiente {
  if (typeof x !== "object" || x === null) return false;
  const p = x as Record<string, unknown>;
  const base =
    typeof p.clave === "string" &&
    typeof p.mesaId === "string" &&
    typeof p.numero === "number" &&
    typeof p.creadoEn === "number" &&
    typeof p.intentado === "boolean" &&
    typeof p.intentos === "number" &&
    ESTADOS.includes(p.estado) &&
    (p.error === null || typeof p.error === "string");
  if (!base) return false;
  if (p.tipo === "apertura") return (p.comensales === null || typeof p.comensales === "number") && typeof p.referencia === "string" && (p.reservaId === null || typeof p.reservaId === "string");
  return p.tipo === "comanda" && typeof p.sessionId === "string" && Array.isArray(p.items) && p.items.every(esItem) && Array.isArray(p.libres) && p.libres.every(esLibre);
}

/** Reads the stored queue. One damaged entry never takes the others with it. */
export function leerCola(crudo: string | null): Cola {
  if (crudo === null) return COLA_VACIA;
  try {
    const d: unknown = JSON.parse(crudo);
    return Array.isArray(d) ? d.filter(esPendiente) : COLA_VACIA;
  } catch {
    return COLA_VACIA;
  }
}

export const encolar = (c: Cola, p: Pendiente): Cola => (c.some((x) => x.clave === p.clave) ? c : [...c, p]);
export const quitar = (c: Cola, clave: string): Cola => c.filter((p) => p.clave !== clave);

const cambiar = (c: Cola, clave: string, cambios: Partial<Base>): Cola => c.map((p) => (p.clave === clave ? { ...p, ...cambios } : p));

export const marcarIntentado = (c: Cola, clave: string): Cola => cambiar(c, clave, { intentado: true });
export const reintentar = (c: Cola, clave: string): Cola => cambiar(c, clave, { estado: "pendiente", intentos: 0, error: null });

/** An answer that settles nothing (it is not a rejection): after `INTENTOS_MAX` the waiter decides. */
export function sumarFallo(c: Cola, clave: string, mensaje: string): Cola {
  return c.map((p) => {
    if (p.clave !== clave) return p;
    const intentos = p.intentos + 1;
    return intentos >= INTENTOS_MAX ? { ...p, intentos, estado: "fallida", error: mensaje } : { ...p, intentos };
  });
}

/** The server rejected it. A rejected opening also stops its comandas: they have no session to go to. */
export function rechazar(c: Cola, clave: string, error: string): Cola {
  const local = sesionLocal(clave);
  return c.map((p) => (p.clave === clave || (p.tipo === "comanda" && p.sessionId === local) ? { ...p, estado: "rechazada", error } : p));
}

/** The table is open on the server: its waiting comandas now have the real session. */
export function confirmarApertura(c: Cola, clave: string, sessionId: string): Cola {
  const local = sesionLocal(clave);
  return quitar(c, clave).map((p) => (p.tipo === "comanda" && p.sessionId === local ? { ...p, sessionId } : p));
}

/** What can go out now, oldest first: never a comanda whose table is still waiting to open. */
export const enviables = (c: Cola): Pendiente[] => c.filter((p) => p.estado === "pendiente" && !(p.tipo === "comanda" && esSesionLocal(p.sessionId)));

/** The opening that is waiting for a table, if any (a rejected one no longer opens it). */
export const aperturaDe = (c: Cola, mesaId: string): AperturaPendiente | null => c.find((p): p is AperturaPendiente => p.tipo === "apertura" && p.mesaId === mesaId && p.estado !== "rechazada") ?? null;

export const comandasDeSesion = (c: Cola, sessionId: string): ComandaPendiente[] => c.filter((p): p is ComandaPendiente => p.tipo === "comanda" && p.sessionId === sessionId && p.estado === "pendiente");

/** What needs the waiter: rejected or failed, of one table or of all of them. */
export const conProblemas = (c: Cola, mesaId?: string): Pendiente[] => c.filter((p) => p.estado !== "pendiente" && (mesaId === undefined || p.mesaId === mesaId));

/** Only what surely never reached the server can be taken back to edit; the rest would risk a duplicate. */
export const sePuedeCorregir = (p: Pendiente): boolean => p.estado === "rechazada" || (p.estado === "pendiente" && !p.intentado);

export const unidades = (p: Pick<ComandaPendiente, "items" | "libres">): number => p.items.reduce((n, i) => n + i.cantidad, 0) + p.libres.reduce((n, l) => n + l.cantidad, 0);
