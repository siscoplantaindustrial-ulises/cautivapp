import type { Id } from "@/convex/_generated/dataModel";
import type { Cuenta } from "@/convex/_lib/cuenta";
import { itemIdsDeConflicto, quitarTomados, seleccionAArgs, type SeleccionItems } from "@/lib/cobro-mesa/cobro-mesa";
import type { Forma } from "@/lib/pago-mesa/pago-mesa";

/**
 * pago-por-items T4 (S5 S6): the diner pays one person's part or items and fractions. The client only picks who or what;
 * the amount is always the server's quote (`pagosMesa:cotizar`).
 */

export type FormaDiner = Forma | "persona" | "items";
/** Order of the forma buttons: the most used first. */
export const FORMAS_DINER = ["todo", "persona", "partes", "items", "monto"] as const satisfies readonly FormaDiner[];

/** How many formas show before «Más opciones». */
const FORMAS_A_LA_VISTA = 3;

/**
 * The formas the diner can use now: the first ones on sight and the rest behind «Más opciones». «Lo de una persona» needs
 * names on the table and «Partes iguales» a table that can split.
 */
export function formasParaElegir(o: { conNombres: boolean; conPartes: boolean }): { aLaVista: FormaDiner[]; mas: FormaDiner[] } {
  const posibles = FORMAS_DINER.filter((f) => (f !== "persona" || o.conNombres) && (f !== "partes" || o.conPartes));
  return { aLaVista: posibles.slice(0, FORMAS_A_LA_VISTA), mas: posibles.slice(FORMAS_A_LA_VISTA) };
}

export type EleccionDetalle = { personaId: string | null; seleccion: SeleccionItems };

export type DetalleForma =
  | { forma: "persona"; personaId: Id<"sessionPersons"> }
  | { forma: "items"; seleccion: { itemId: Id<"orderItems">; numerador: number; denominador: number }[] }
  | { forma: Forma };

/** The forma part of the arguments of `cotizar`, `pagar` and `pedirPago`; the old formas send only their name. */
export function detalleDeForma(forma: FormaDiner, e: EleccionDetalle): DetalleForma {
  if (forma === "persona") return { forma, personaId: (e.personaId ?? "") as Id<"sessionPersons"> };
  if (forma === "items") return { forma, seleccion: seleccionAArgs(e.seleccion).map((l) => ({ ...l, itemId: l.itemId as Id<"orderItems"> })) };
  return { forma };
}

/** A person or at least one item is still to be picked before there is something to quote. */
export const faltaElegir = (forma: FormaDiner, e: EleccionDetalle): boolean =>
  (forma === "persona" && e.personaId === null) || (forma === "items" && Object.keys(e.seleccion).length === 0);

/** The people who still owe something: the ones one can pay for. */
export function personasQueDeben(c: Cuenta): { id: string; nombre: string; falta: number }[] {
  return (c.porPersona?.personas ?? []).filter((p) => p.falta > 0).map((p) => ({ id: p.id, nombre: p.nombre, falta: p.falta }));
}

/** «Soy …» preselects the person for "Pagar lo mío", only while they still owe something. */
export const personaInicial = (soy: string | null, deben: readonly { id: string }[]): string | null =>
  soy !== null && deben.some((p) => p.id === soy) ? soy : null;

/** Names of live items of the bill, in the order asked; unknown or voided ones are skipped. */
export function nombresDeItems(c: Cuenta, ids: readonly string[]): string[] {
  return ids.flatMap((id) => {
    const i = c.items.find((x) => !x.anulado && x.itemId === id);
    return i === undefined || i.anulado ? [] : [i.nombre];
  });
}

/**
 * §9 (S6): when the server says somebody took items (CONFLICT with `itemIds`), they leave the selection. Null when the
 * error is not that conflict; `quitados` can be empty if none of the taken items were selected.
 */
export function quitarTomadosDeError(e: unknown, sel: SeleccionItems, c: Cuenta | null | undefined): { seleccion: SeleccionItems; quitados: string[]; nombres: string[] } | null {
  const ids = itemIdsDeConflicto(e);
  if (ids.length === 0) return null;
  const { seleccion, quitados } = quitarTomados(sel, ids);
  return { seleccion, quitados, nombres: c ? nombresDeItems(c, quitados) : [] };
}

/**
 * The chosen person finished paying (they no longer owe) while the diner was choosing: back to «Soy» if that person still
 * owes, or to none. `nombre` is who it was, to say so; `reiniciada` is false when nothing changed.
 */
export function resolverPersona(personaId: string | null, c: Cuenta, soy: string | null): { personaId: string | null; reiniciada: boolean; nombre: string | null } {
  if (personaId === null) return { personaId: null, reiniciada: false, nombre: null };
  const deben = personasQueDeben(c);
  if (deben.some((p) => p.id === personaId)) return { personaId, reiniciada: false, nombre: null };
  const nombre = c.porPersona?.personas.find((p) => p.id === personaId)?.nombre ?? null;
  return { personaId: personaInicial(soy, deben), reiniciada: true, nombre };
}
