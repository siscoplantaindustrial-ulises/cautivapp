import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader, MutationCtx } from "../_generated/server";
import { getConfiguracion } from "./configuracion";
import { wallClock } from "./tiempo";

/**
 * Kitchen printer (docs/features/cocina-y-barra.md §15). A job only says which items of which
 * order go on paper; the lines are rendered when the bridge asks for them, so a reprint or a
 * late print shows the current state (a voided item reads as voided).
 */

/** A job older than this is not printed on its own any more (the PC was off all night). */
export const VIGENCIA_MS = 6 * 60 * 60_000;

export type Linea = { t: string; e?: "titulo" | "grande" | "separador" };

/** The sectors the active printers cover; `null` when no printer is registered and active. */
async function sectoresImpresos(db: DatabaseReader): Promise<Set<string> | null> {
  const activas = (await db.query("printDevices").collect()).filter((d) => d.activo);
  return activas.length === 0 ? null : new Set<string>(activas.flatMap((d) => d.sectores));
}

/** A new comanda (or items added to it). Without an active printer nothing is queued. */
export async function encolarComanda(ctx: Pick<MutationCtx, "db">, orderId: Id<"orders">, itemIds: Id<"orderItems">[]) {
  const sectores = await sectoresImpresos(ctx.db);
  if (sectores === null) return;
  const van: Id<"orderItems">[] = [];
  for (const id of itemIds) {
    const item = await ctx.db.get(id);
    // promo-libre: the libre item (rol `cobro`) is a charge, nothing to prepare.
    if (item === null || item.anulado || item.libre?.rol === "cobro") continue;
    if (item.sectores.some((s) => sectores.has(s))) van.push(id);
  }
  if (van.length === 0) return;
  await ctx.db.insert("printJobs", { orderId, tipo: "comanda", itemIds: van, impreso: false, creadoEn: Date.now() });
}

/** A voided item the kitchen has on paper (or queued) and has not handed over yet. */
export async function encolarAnulacion(ctx: Pick<MutationCtx, "db">, item: Doc<"orderItems">) {
  if (item.estadoPreparacion === "entregado") return;
  const trabajos = await ctx.db
    .query("printJobs")
    .withIndex("by_order", (q) => q.eq("orderId", item.orderId))
    .collect();
  if (!trabajos.some((t) => t.tipo === "comanda" && t.itemIds.includes(item._id))) return;
  await ctx.db.insert("printJobs", { orderId: item.orderId, tipo: "anulacion", itemIds: [item._id], impreso: false, creadoEn: Date.now() });
}

function hora(ms: number, zonaHoraria: string) {
  const w = wallClock(ms, zonaHoraria);
  return `${String(w.h).padStart(2, "0")}:${String(w.mi).padStart(2, "0")}`;
}

/** The ticket of a job, or `null` when there is nothing left to print (a closed table's comanda). */
export async function lineasDeTrabajo(db: DatabaseReader, trabajo: Doc<"printJobs">): Promise<Linea[] | null> {
  const order = await db.get(trabajo.orderId);
  if (order === null) return null;
  const sesion = order.sessionId === undefined ? null : await db.get(order.sessionId);
  // A closed table is not cooked, but its voids still have to reach the kitchen.
  if (trabajo.tipo === "comanda" && sesion !== null && sesion.estado !== "abierta") return null;
  const mesa = sesion === null ? null : await db.get(sesion.tableId);
  const mozo = order.creadoPor === undefined ? null : await db.get(order.creadoPor);
  const { zonaHoraria } = await getConfiguracion({ db });

  const lineas: Linea[] = [];
  if (trabajo.tipo === "anulacion") lineas.push({ t: "ANULADO", e: "titulo" });
  if (trabajo.reimpresion === true) lineas.push({ t: "REIMPRESION", e: "titulo" });
  lineas.push({ t: mesa === null ? "SIN MESA" : `MESA ${mesa.numero}`, e: "titulo" });
  if (sesion?.referencia) lineas.push({ t: sesion.referencia, e: "grande" });
  lineas.push({ t: `${hora(trabajo.creadoEn, zonaHoraria)}${mozo?.nombre ? ` - ${mozo.nombre}` : ""}` });
  if (trabajo.tipo === "comanda" && order.tomadaEn !== undefined) {
    lineas.push({ t: `Tomada ${hora(order.tomadaEn, zonaHoraria)}, sin conexion` });
  }
  lineas.push({ t: "", e: "separador" });
  for (const id of trabajo.itemIds) {
    const item = await db.get(id);
    if (item === null) continue;
    const anulado = item.anulado || order.estado === "cancelado";
    const marca = anulado && trabajo.tipo === "comanda" ? "ANULADO: " : "";
    lineas.push({ t: `${marca}${item.cantidad} x ${item.nombre}`, e: "grande" });
    for (const x of item.variantes) lineas.push({ t: `  ${x.grupo}: ${x.opcion}` });
    if (item.notas) lineas.push({ t: `  * ${item.notas}`, e: "grande" });
    if (trabajo.tipo === "anulacion" && item.motivoAnulacion) lineas.push({ t: `  Motivo: ${item.motivoAnulacion}` });
  }
  return lineas;
}
