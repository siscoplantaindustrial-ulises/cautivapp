import type { Cuenta, ItemCuenta } from "@/convex/_lib/cuenta";

/** cuenta-en-vivo S1 S12: qué líneas muestra el ticket de la cuenta. */
export function vistaCuenta(c: Cuenta) {
  return {
    vacia: c.items.length === 0,
    mostrarDescuentos: c.descuentos > 0,
    /** descuentos-puntuales S9: por línea (mismo orden que `c.items`), qué le sacaron y cuánto queda. */
    items: c.items.map((i) => {
      if (i.anulado) return { conDescuento: false, descuento: 0, neto: 0 };
      return { conDescuento: i.descuento > 0, descuento: i.descuento, neto: i.subtotal - i.descuento };
    }),
    mostrarEnProceso: c.enProceso > 0,
    /** L5: un saldo negativo es crédito de la mesa y se muestra "a favor". */
    aFavor: c.saldo < 0,
    saldoMostrado: Math.abs(c.saldo),
  };
}

/** S10: "Cobrar" solo con `payments.register`, saldo > 0 y ningún pago en proceso. */
export function puedeCobrar(c: Cuenta | null | undefined, permisos: readonly string[]): boolean {
  return !!c && permisos.includes("payments.register") && c.saldo > 0 && c.enProceso === 0;
}

/** pago-por-items S4: how an item looks in the bill. Never who paid it (cuenta-en-vivo R3). */
export type EstadoItemCuenta = "pagado" | "enProceso" | "pendiente";

export const estadoDeItem = (i: { pagado: boolean; enProceso?: boolean }): EstadoItemCuenta => (i.pagado ? "pagado" : i.enProceso ? "enProceso" : "pendiente");

type Reparto = NonNullable<Cuenta["porPersona"]>;
type ItemDePersona = Reparto["personas"][number]["items"][number];
type ItemSinAsignar = Reparto["sinAsignar"][number];

export type GrupoPersona = {
  id: string;
  nombre: string;
  subtotal: number;
  /** What the person still owes. */
  falta: number;
  /** Has consumption and owes nothing. */
  saldada: boolean;
  items: (Omit<ItemDePersona, "pagado" | "enProceso"> & { estado: EstadoItemCuenta })[];
};

export type VistaPorPersona = {
  personas: GrupoPersona[];
  sinAsignar: { total: number; items: (Omit<ItemSinAsignar, "pagado" | "enProceso"> & { estado: EstadoItemCuenta })[] };
};

/** S4: the bill grouped by person with subtotals; null when the table has no people (the ticket stays as it was). */
export function vistaPorPersona(c: Cuenta): VistaPorPersona | null {
  const r = c.porPersona;
  if (r === undefined) return null;
  // An item of «De todos» is listed only in that group; its equal share still counts in each person's subtotal and falta.
  const deTodos = new Set(r.sinAsignar.map((i) => i.itemId));
  return {
    // A person whose card would have no own items (only a share of «De todos») gets no card.
    personas: r.personas.filter((p) => p.items.some((i) => !deTodos.has(i.itemId))).map((p) => ({
      id: p.id,
      nombre: p.nombre,
      subtotal: p.subtotal,
      falta: p.falta,
      saldada: p.subtotal > 0 && p.falta === 0,
      items: p.items.filter((i) => !deTodos.has(i.itemId)).map(({ pagado, enProceso, ...i }) => ({ ...i, estado: estadoDeItem({ pagado, enProceso }) })),
    })),
    sinAsignar: {
      total: r.sinAsignar.reduce((a, i) => a + i.neto, 0),
      items: r.sinAsignar.map(({ pagado, enProceso, ...i }) => ({ ...i, estado: estadoDeItem({ pagado, enProceso }) })),
    },
  };
}

/** Two items with the same key read the same in the ticket. The discount amount is left out: a discount on the whole bill is split in cents. */
function claveDeItem(i: ItemCuenta): string {
  if (i.anulado) return JSON.stringify(["anulado", i.nombre, i.opciones]);
  const descuento = i.descuento === 0 ? "sin" : i.descuento >= i.subtotal ? "total" : "parcial";
  return JSON.stringify([i.nombre, i.opciones, i.precioUnitario, estadoDeItem(i), descuento, i.promo?.nombre, i.promo?.tipo, i.promo?.valor, i.promoLibre?.nombre, i.promoLibre?.rol]);
}

/**
 * The bill as the ticket shows it: identical items in one line («3 × Cerveza»), at the place of the first one. Items are joined
 * only when they belong to exactly the same people (or to nobody), so María's never mix with the table's or with Juan's. Only for
 * reading: a joined line keeps the id of its first item, so paying, assigning or voiding must use the original bill. No total changes.
 */
export function unirIguales(c: Cuenta): Cuenta {
  const r = c.porPersona;
  const items: ItemCuenta[] = [];
  const lugar = new Map<string, number>();
  /** Id of a joined item → id of the first item of its line. */
  const primero = new Map<string, string>();
  for (const i of c.items) {
    const duenos = i.anulado || i.itemId === undefined ? [] : asignadasDe(c, i.itemId);
    const clave = JSON.stringify([claveDeItem(i), duenos]);
    const n = lugar.get(clave);
    if (n === undefined) {
      lugar.set(clave, items.length);
      items.push(i);
      continue;
    }
    const a = items[n];
    if (a.anulado || i.anulado) {
      items[n] = { ...a, cantidad: a.cantidad + i.cantidad };
      continue;
    }
    if (a.itemId !== undefined && i.itemId !== undefined) primero.set(i.itemId, a.itemId);
    items[n] = {
      ...a,
      cantidad: a.cantidad + i.cantidad,
      subtotal: a.subtotal + i.subtotal,
      descuento: a.descuento + i.descuento,
      ...(a.promo && i.promo ? { promo: { ...a.promo, descuento: a.promo.descuento + i.promo.descuento } } : {}),
      // They describe one single item; a joined line has no fraction to pick.
      falta: undefined,
      libre: undefined,
    };
  }
  if (r === undefined) return { ...c, items };
  /** Adds each joined row to the row of the first item of its line. */
  function unirFilas<F extends { itemId: string }>(filas: readonly F[], sumar: (a: F, b: F) => F): F[] {
    const out = new Map<string, F>();
    for (const f of filas) {
      const id = primero.get(f.itemId) ?? f.itemId;
      const a = out.get(id);
      out.set(id, a === undefined ? f : sumar(a, f));
    }
    return [...out.values()];
  }
  return {
    ...c,
    items,
    porPersona: {
      personas: r.personas.map((p) => ({
        ...p,
        items: unirFilas(p.items, (a, b) => ({ ...a, cantidad: a.cantidad + b.cantidad, monto: a.monto + b.monto, falta: a.falta + b.falta })),
      })),
      sinAsignar: unirFilas(r.sinAsignar, (a, b) => ({ ...a, cantidad: a.cantidad + b.cantidad, neto: a.neto + b.neto })),
    },
  };
}

export type ItemAsignable = {
  itemId: string;
  nombre: string;
  opciones: string[];
  cantidad: number;
  /** After its discount. */
  neto: number;
  estado: EstadoItemCuenta;
  /** S3: covered by a payment (paid, in process or with a fraction taken): its people cannot change. */
  bloqueado: boolean;
  personaIds: string[];
  /** L18: who ordered it (kept when reassigned); absent when unknown. */
  pedidoPor?: string;
};

/** The people an item is assigned to; none when it is unassigned ("de la mesa") or unknown. */
export function asignadasDe(c: Cuenta, itemId: string): string[] {
  const r = c.porPersona;
  if (r === undefined || r.sinAsignar.some((i) => i.itemId === itemId)) return [];
  return r.personas.filter((p) => p.items.some((i) => i.itemId === itemId)).map((p) => p.id);
}

/** S3: the live items of the bill that can be reassigned; a covered one (not `libre`, paid or in process) is locked. */
export function itemsAsignables(c: Cuenta): ItemAsignable[] {
  return c.items.flatMap((i) => {
    if (i.anulado || i.itemId === undefined) return [];
    const parcial = i.libre !== undefined && i.libre.numerador !== i.libre.denominador;
    return [
      {
        itemId: i.itemId,
        nombre: i.nombre,
        opciones: i.opciones,
        cantidad: i.cantidad,
        neto: i.subtotal - i.descuento,
        estado: estadoDeItem(i),
        bloqueado: i.pagado || !!i.enProceso || parcial,
        personaIds: asignadasDe(c, i.itemId),
        ...(i.pedidoPor === undefined ? {} : { pedidoPor: i.pedidoPor }),
      },
    ];
  });
}

/** S3: toggles a person in the multi-select of an item. */
export const alternarPersona = (ids: readonly string[], id: string): string[] => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);

/** The CONFLICT of `personas:asignar` when `esperado` no longer matches (the server's own message). */
export const MSG_CAMBIO_ASIGNACION = "Alguien cambió de quién es este ítem; revisalo.";

/** S3: did the save fail because somebody else changed the item's people meanwhile? */
export function esCambioAjeno(e: unknown): boolean {
  const data = typeof e === "object" && e !== null ? (e as { data?: unknown }).data : undefined;
  return typeof data === "object" && data !== null && (data as { code?: unknown }).code === "CONFLICT" && (data as { message?: unknown }).message === MSG_CAMBIO_ASIGNACION;
}
