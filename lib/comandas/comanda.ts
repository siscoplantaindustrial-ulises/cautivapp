/**
 * comandas-mozo T4: pure logic of the waiter's comanda (the items being loaded for one
 * table) and of its send. S11: a send is never taken as done; once it starts it keeps its
 * key and its items until the server confirms it, so every retry sends the same thing.
 */

import { CANTIDAD_MAX } from "@/lib/takeaway/carrito";

export interface ItemComanda {
  id: string;
  productId: string;
  nombre: string;
  /** Chosen modifier option ids (sent to the server). */
  opciones: string[];
  /** Chosen option names (shown to the waiter). */
  variantes: string[];
  cantidad: number;
  notas: string;
}

export interface Comanda {
  items: ItemComanda[];
  /** The send key while a send is unconfirmed; null when the comanda can still change. */
  clave: string | null;
}

export const COMANDA_VACIA: Comanda = { items: [], clave: null };

function aleatorioHex(bytes: number): string {
  // crypto.randomUUID is missing over plain http on the LAN; getRandomValues is not.
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** A key the server accepts (`/^[A-Za-z0-9_-]{16,64}$/`). */
export const nuevaClave = () => aleatorioHex(16);

const mismaLinea = (a: Omit<ItemComanda, "id">, b: Omit<ItemComanda, "id">) =>
  a.productId === b.productId && a.opciones.join() === b.opciones.join() && a.notas.trim() === b.notas.trim();

const bloqueada = (c: Comanda) => c.clave !== null;

/** Adds an item; the same product with the same choice and notes adds up its quantity. */
export function agregarItem(c: Comanda, item: Omit<ItemComanda, "id">): Comanda {
  if (bloqueada(c)) return c;
  const igual = c.items.find((i) => mismaLinea(i, item));
  if (igual !== undefined) {
    return cambiarCantidad(c, igual.id, item.cantidad);
  }
  return { ...c, items: [...c.items, { ...item, id: aleatorioHex(8) }] };
}

export function quitarItem(c: Comanda, id: string): Comanda {
  if (bloqueada(c)) return c;
  return { ...c, items: c.items.filter((i) => i.id !== id) };
}

/** Quantity stays within 1–99 (pedidos-core). */
export function cambiarCantidad(c: Comanda, id: string, delta: number): Comanda {
  if (bloqueada(c)) return c;
  return {
    ...c,
    items: c.items.map((i) => (i.id === id ? { ...i, cantidad: Math.min(CANTIDAD_MAX, Math.max(1, i.cantidad + delta)) } : i)),
  };
}

export function cambiarNotas(c: Comanda, id: string, notas: string): Comanda {
  if (bloqueada(c)) return c;
  return { ...c, items: c.items.map((i) => (i.id === id ? { ...i, notas } : i)) };
}

/** Starts (or retries) a send: the first attempt takes a key, every retry reuses it. */
export function iniciarEnvio(c: Comanda, generar: () => string = nuevaClave): Comanda {
  return { ...c, clave: c.clave ?? generar() };
}

export const envioConfirmado = (): Comanda => COMANDA_VACIA;

/** The server answered no: nothing was stored, so the comanda can change and use a new key. */
export const envioRechazado = (c: Comanda): Comanda => ({ ...c, clave: null });

/** A ConvexError carries `data`; a lost connection or a timeout does not. */
export function esRechazoDelServidor(e: unknown): boolean {
  return typeof e === "object" && e !== null && (e as { data?: unknown }).data !== undefined;
}

/** The `items` argument of `comandas:enviar`. */
export function cargaDelEnvio(c: Comanda) {
  return c.items.map((i) => {
    const notas = i.notas.trim();
    return { productId: i.productId, opciones: i.opciones, cantidad: i.cantidad, ...(notas === "" ? {} : { notas }) };
  });
}

const ORDEN_ESTADO: Record<string, number> = { listo: 0, en_preparacion: 1, pendiente: 2, entregado: 3 };

/** S4: what the waiter acts on first: ready, then in preparation, pending, delivered; voided last. */
export function ordenarItems<T extends { estado: string; anulado: boolean }>(items: readonly T[]): T[] {
  const peso = (i: T) => (i.anulado ? 9 : (ORDEN_ESTADO[i.estado] ?? 5));
  return items
    .map((item, n) => ({ item, n }))
    .sort((a, b) => peso(a.item) - peso(b.item) || a.n - b.n)
    .map(({ item }) => item);
}

interface GrupoLimites {
  _id: string;
  obligatorio: boolean;
  minimo: number;
  maximo: number;
}

/** S3: every group within its limits (a mandatory group needs at least one option). */
export function seleccionCompleta(grupos: readonly GrupoLimites[], seleccion: Record<string, string[]>): boolean {
  return grupos.every((g) => {
    const n = (seleccion[g._id] ?? []).length;
    const minimo = g.obligatorio ? Math.max(g.minimo, 1) : g.minimo;
    return n >= minimo && n <= g.maximo;
  });
}
