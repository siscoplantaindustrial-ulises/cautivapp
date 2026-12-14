import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";
import { accessError } from "./errors";

/** Shared steps of venta rápida (odd/tasks/venta-rapida.md): the bar counter shifts. */

export const VENTA_RAPIDA_MSG = {
  yaAbierto: "Ya hay un turno de venta rápida abierto.",
  sinTurno: "No hay un turno de venta rápida abierto.",
  sinProducto: "Ese producto no está en la carta.",
  fueraDelTicket: "Ese producto no está en el ticket.",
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

/** One more unit of `productId`: bumps its line, or adds it with the given price snapshot. */
export function sumarUnidad(lineas: readonly LineaTurno[], nueva: Omit<LineaTurno, "cantidad">): LineaTurno[] {
  return lineas.some((l) => l.productId === nueva.productId)
    ? lineas.map((l) => (l.productId === nueva.productId ? { ...l, cantidad: l.cantidad + 1 } : l))
    : [...lineas, { ...nueva, cantidad: 1 }];
}

/** One unit less of `productId`; the line disappears at 0. */
export function restarUnidad(lineas: readonly LineaTurno[], productId: Id<"products">): LineaTurno[] {
  return lineas.flatMap((l) =>
    l.productId !== productId ? [l] : l.cantidad > 1 ? [{ ...l, cantidad: l.cantidad - 1 }] : [],
  );
}

/** Id and name of a user, or null if it no longer exists. Nothing else of a person leaves the server. */
export async function persona(db: DatabaseReader, id: Id<"users"> | undefined) {
  if (id === undefined) return null;
  const u = await db.get(id);
  return u === null ? null : { _id: u._id, nombre: u.nombre };
}
