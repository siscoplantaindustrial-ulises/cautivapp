import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";
import { accessError } from "./errors";

/** Shared steps of venta rápida (odd/tasks/venta-rapida.md): the bar counter shifts. */

export const VENTA_RAPIDA_MSG = {
  yaAbierto: "Ya hay un turno de venta rápida abierto.",
  sinTurno: "No hay un turno de venta rápida abierto.",
  sinProducto: "Ese producto no está en la carta.",
  fueraDelTicket: "Ese producto no está en el ticket.",
  sinAtajo: "Ese atajo no está disponible.",
  nadaParaDeshacer: "No hay nada para deshacer.",
} as const;

export type LineaTurno = Doc<"ventaRapidaTurnos">["lineas"][number];

/** The single open shift, or INVALID_TRANSITION when none is open. */
export async function turnoAbierto(db: DatabaseReader): Promise<Doc<"ventaRapidaTurnos">> {
  const turno = await db
    .query("ventaRapidaTurnos")
    .withIndex("by_estado_abiertoEn", (q) => q.eq("estado", "abierto"))
    .first();
  if (turno === null) throw accessError("INVALID_TRANSITION", VENTA_RAPIDA_MSG.sinTurno);
  return turno;
}

/** Total (cents) and item count (sum of quantities) of a set of lines. */
export function totalesDe(lineas: readonly LineaTurno[]): { total: number; cantidadItems: number } {
  let total = 0;
  let cantidadItems = 0;
  for (const l of lineas) {
    total += l.precioUnitario * l.cantidad;
    cantidadItems += l.cantidad;
  }
  return { total, cantidadItems };
}

/** Lines as the API shows them: with their subtotal in cents. */
export function vistaLineas(lineas: readonly LineaTurno[]) {
  return lineas.map((l) => ({ ...l, subtotal: l.precioUnitario * l.cantidad }));
}

/** Category label stored in the lines of atajos (and shown in the exports). */
export const CATEGORIA_ATAJOS = "Atajos";

/** What identifies a line: its product, or its atajo (ids of different tables never collide). */
export function claveDeLinea(l: Pick<LineaTurno, "productId" | "atajoId">): string {
  return (l.productId ?? l.atajoId)!;
}

/** One more unit of the line with that key: bumps it, or adds it with the given snapshot. */
export function sumarUnidad(lineas: readonly LineaTurno[], nueva: Omit<LineaTurno, "cantidad">): LineaTurno[] {
  const clave = claveDeLinea(nueva);
  return lineas.some((l) => claveDeLinea(l) === clave)
    ? lineas.map((l) => (claveDeLinea(l) === clave ? { ...l, cantidad: l.cantidad + 1 } : l))
    : [...lineas, { ...nueva, cantidad: 1 }];
}

/** One unit less of the line with that key; the line disappears at 0. */
export function restarUnidad(lineas: readonly LineaTurno[], clave: string): LineaTurno[] {
  return lineas.flatMap((l) =>
    claveDeLinea(l) !== clave ? [l] : l.cantidad > 1 ? [{ ...l, cantidad: l.cantidad - 1 }] : [],
  );
}

/** Id and name of a user, or null if it no longer exists. Nothing else of a person leaves the server. */
export async function persona(db: DatabaseReader, id: Id<"users"> | undefined) {
  if (id === undefined) return null;
  const u = await db.get(id);
  return u === null ? null : { _id: u._id, nombre: u.nombre };
}
