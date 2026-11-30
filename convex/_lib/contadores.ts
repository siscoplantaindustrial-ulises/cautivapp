import type { QueryCtx } from "../_generated/server";
import { getConfiguracion } from "./configuracion";
import { esperaPago } from "./pagosOrden";
import { ABIERTOS } from "./takeawayPedido";
import { fechaDelBar } from "./viandas";

/**
 * panel-contadores S3: what still needs an action in each panel tab. Counts only; never
 * items, totals or customer data. Each count mirrors the list its tab shows.
 */

/** Same window as `devoluciones:lista`, which puts the payments flagged for review first. */
const VENTANA_PAGOS = 500;

/** `takeawayPanel:cola`: `pendiente` orders plus the open ones flagged `revision` (R5), each once. */
export async function contarTakeAway(ctx: QueryCtx): Promise<number> {
  let total = 0;
  for (const estado of ABIERTOS) {
    const orders = await ctx.db
      .query("orders")
      .withIndex("by_estado", (q) => q.eq("estado", estado))
      .collect();
    total += orders.filter(
      (o) =>
        o.canal === "takeaway" &&
        o.takeAway !== undefined &&
        !esperaPago(o) &&
        (estado === "pendiente" || o.takeAway.revision === true),
    ).length;
  }
  return total;
}

/** `viandasPanel:lista` of the bar's today: not `entregado` nor `cancelado`. */
export async function contarViandas(ctx: QueryCtx): Promise<number> {
  const { zonaHoraria } = await getConfiguracion(ctx);
  const fecha = fechaDelBar(Date.now(), zonaHoraria);
  const orders = await ctx.db
    .query("orders")
    .withIndex("by_vianda_fecha", (q) => q.eq("vianda.fecha", fecha))
    .collect();
  return orders.filter((o) => !esperaPago(o) && o.estado !== "entregado" && o.estado !== "cancelado").length;
}

/** `devoluciones:lista`: payments flagged for review. */
export async function contarPagosEnRevision(ctx: QueryCtx): Promise<number> {
  const recientes = await ctx.db.query("payments").order("desc").take(VENTANA_PAGOS);
  return recientes.filter((p) => p.revision !== undefined).length;
}

/** `reservasPanel:agenda` of the bar's today: `confirmada` reservations whose party has not arrived (L3). */
export async function contarReservasPorLlegar(ctx: QueryCtx): Promise<number> {
  const { zonaHoraria } = await getConfiguracion(ctx);
  const fecha = fechaDelBar(Date.now(), zonaHoraria);
  const rows = await ctx.db
    .query("reservations")
    .withIndex("by_fecha_hora", (q) => q.eq("fecha", fecha))
    .collect();
  return rows.filter((r) => r.estado === "confirmada").length;
}
