import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader, DatabaseWriter } from "../_generated/server";
import { itemsDeSesion } from "./comandas";
import { getConfiguracion } from "./configuracion";
import { pedidosCobrados } from "./descuentos";
import { coberturasActivas } from "./pagosSesion";
import type { NuevoItem } from "./pedidos";
import { descuentosPorUnidad, dosPorUnoAplica, evaluarPromo, type PromoMotor } from "./promos";

/**
 * promos T2 (S2-S10, ADR-013): the I/O around the pure engine of `_lib/promos.ts`. When an item is created at a table
 * session (mesa channel only: the waiter's comanda and the items added to a mesa order) the active promos are
 * evaluated at the load instant in the bar's zone and the winner is stored on the item as a snapshot; the promo's
 * `usosUsados` moves in the same mutation, so Convex's transaction makes the count atomic. Take-away and viandas
 * never call this module.
 */

type Ctx = { db: DatabaseWriter };
type Promo = Doc<"promos">;

const suma = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

const aMotor = (p: Promo, usosUsados: number): PromoMotor => ({
  id: p._id,
  tipo: p.tipo,
  valor: p.valor,
  alcance: p.alcance,
  productIds: p.productIds,
  categoryIds: p.categoryIds,
  vigenciaDesde: p.vigenciaDesde,
  vigenciaHasta: p.vigenciaHasta,
  dias: p.dias,
  horaDesde: p.horaDesde,
  horaHasta: p.horaHasta,
  limiteUsos: p.limiteUsos,
  usosUsados,
  estado: p.estado,
  creadoEn: p.creadoEn,
});

const snapshot = (p: Promo, descuentoPorUnidad: number[]): NonNullable<Doc<"orderItems">["promo"]> => ({
  promoId: p._id,
  nombre: p.nombre,
  tipo: p.tipo,
  valor: p.valor,
  descuentoPorUnidad,
  descuentoTotal: suma(descuentoPorUnidad),
  unidadesBonificadas: descuentoPorUnidad.filter((d) => d > 0).length,
});

/**
 * S2-S8: the items about to be created in the table session `sessionId`, each with the promo that wins for it (if any)
 * and the 2x1 promos that counted it. The units already loaded in the session (and the ones earlier in this same batch)
 * pair a 2x1. `usosUsados` of the promos that bonified is increased here: call it in the mutation that inserts the items.
 */
export async function aplicarPromosMesa(ctx: Ctx, sessionId: Id<"tableSessions">, items: NuevoItem[], ahora: number): Promise<NuevoItem[]> {
  // S14: a deleted promo never applies again (the snapshots on loaded items stay).
  const activas = (await ctx.db.query("promos").withIndex("by_estado", (q) => q.eq("estado", "activa")).collect()).filter((p) => p.eliminada !== true);
  if (activas.length === 0) return items;
  const { zonaHoraria } = await getConfiguracion(ctx);
  const usos = new Map(activas.map((p) => [p._id, p.usosUsados]));
  const cargados: { productId: Id<"products">; cantidad: number; promosDosPorUno?: Id<"promos">[] }[] = (await itemsDeSesion(ctx.db, sessionId))
    .filter((f) => !f.anulado)
    .map((f) => f.item);
  const previasDe = (promoId: Id<"promos">, productId: Id<"products">) =>
    suma(cargados.filter((i) => i.productId === productId && i.promosDosPorUno?.includes(promoId) === true).map((i) => i.cantidad));

  const out: NuevoItem[] = [];
  for (const item of items) {
    const producto = (await ctx.db.get(item.productId))!;
    const datos = { productId: item.productId, categoryId: producto.categoryId, precioUnitario: item.precioUnitario, cantidad: item.cantidad };
    let mejor: { promo: Promo; porUnidad: number[]; total: number } | null = null;
    const pares: Id<"promos">[] = [];
    for (const p of activas) {
      const motor = aMotor(p, usos.get(p._id)!);
      if (dosPorUnoAplica(motor, item.productId, producto.categoryId, ahora, zonaHoraria)) pares.push(p._id);
      const r = evaluarPromo({ promos: [motor], item: datos, ahora, zonaHoraria, unidadesPrevias2x1: previasDe(p._id, item.productId) });
      if (r === null) continue;
      const gana =
        mejor === null ||
        r.descuentoTotal > mejor.total ||
        (r.descuentoTotal === mejor.total && (p.creadoEn < mejor.promo.creadoEn || (p.creadoEn === mejor.promo.creadoEn && p._id < mejor.promo._id)));
      if (gana) mejor = { promo: p, porUnidad: r.descuentoPorUnidad, total: r.descuentoTotal };
    }
    const nuevo: NuevoItem = {
      ...item,
      ...(mejor === null ? {} : { promo: snapshot(mejor.promo, mejor.porUnidad) }),
      ...(pares.length === 0 ? {} : { promosDosPorUno: pares }),
    };
    if (mejor !== null) usos.set(mejor.promo._id, usos.get(mejor.promo._id)! + nuevo.promo!.unidadesBonificadas);
    cargados.push({ productId: item.productId, cantidad: item.cantidad, promosDosPorUno: pares });
    out.push(nuevo);
  }
  for (const p of activas) if (usos.get(p._id) !== p.usosUsados) await ctx.db.patch(p._id, { usosUsados: usos.get(p._id)! });
  return out;
}

/**
 * promos-2x1-claro S4: the ids of the products where a 2x1 would count an item loaded at `ahora` (same rule as
 * `aplicarPromosMesa`, see `dosPorUnoAplica`). Read-only: the comanda hint.
 */
export async function productosConDosPorUno(db: DatabaseReader, ahora: number): Promise<Id<"products">[]> {
  const activas = (await db.query("promos").withIndex("by_estado", (q) => q.eq("estado", "activa")).collect()).filter(
    (p) => p.eliminada !== true && p.tipo === "dosPorUno",
  );
  if (activas.length === 0) return [];
  const { zonaHoraria } = await getConfiguracion({ db });
  const productos = (await db.query("products").collect()).filter((p) => p.activo);
  return productos
    .filter((prod) => activas.some((p) => dosPorUnoAplica(aMotor(p, p.usosUsados), prod._id, prod.categoryId, ahora, zonaHoraria)))
    .map((prod) => prod._id);
}

/** S8 (L3d): the bonified units of a promo come back (an item voided, or taken by the anfitrión benefit). */
async function devolverUsos(ctx: Ctx, promoId: Id<"promos">, unidades: number) {
  const p = await ctx.db.get(promoId);
  if (p !== null && unidades > 0) await ctx.db.patch(promoId, { usosUsados: Math.max(0, p.usosUsados - unidades) });
}

/**
 * S6 (L3c) R4: pairs of the 2x1 promos of the session, recomputed from the live items after a void. Every live unit that a
 * 2x1 counted (`promosDosPorUno`) is numbered in load order (`_creationTime`) per product; the even-numbered ones are free.
 * Only the PARITY is recomputed, among units that were loaded under that promo, and with the values stored in the snapshots
 * (`nombre`, `tipo` "dosPorUno", `valor` 0): the promo as it is today is never read for `tipo`/`valor`/`alcance`/`estado`/window,
 * so editing, pausing or expiring it later changes nothing. A promo that is no longer `activa` still recomputes the parity
 * (it reflects what was loaded). An item that is paid, covered by a payment by items, or won by another promo keeps what it has
 * (it still counts as a unit). The snapshot values come from any item of the session that carries one (a voided one too); with
 * none, the unit cannot become free. `usosUsados` follows the change and stays within 0..`limiteUsos`.
 */
export async function recontarDosPorUno(ctx: Ctx, sessionId: Id<"tableSessions">): Promise<void> {
  const filas = await itemsDeSesion(ctx.db, sessionId);
  const vivos = filas.filter((f) => !f.anulado).map((f) => f.item);
  const promoIds = new Set<Id<"promos">>(vivos.flatMap((i) => i.promosDosPorUno ?? []));
  if (promoIds.size === 0) return;
  const cobrados = await pedidosCobrados(ctx.db, filas);
  const cubiertos = new Set((await coberturasActivas(ctx.db, sessionId)).map((c) => c.itemId));
  for (const promoId of promoIds) {
    // The stored values of this promo (R4), from the snapshots loaded under it.
    const base = filas.map((f) => f.item.promo).find((p) => p?.promoId === promoId && p.tipo === "dosPorUno");
    if ((await ctx.db.get(promoId)) === null) continue;
    const grupos = new Map<Id<"products">, Doc<"orderItems">[]>();
    for (const i of vivos) if (i.promosDosPorUno?.includes(promoId) === true) grupos.set(i.productId, [...(grupos.get(i.productId) ?? []), i]);
    for (const grupo of grupos.values()) {
      grupo.sort((a, b) => a._creationTime - b._creationTime);
      let previas = 0;
      for (const item of grupo) {
        const propio = item.promo?.promoId === promoId;
        const guardado = propio ? item.promo! : base;
        if (guardado !== undefined && (item.promo === undefined || propio) && !cobrados.has(item.orderId) && !cubiertos.has(item._id)) {
          const actual = (await ctx.db.get(promoId))!;
          const propias = propio ? item.promo!.unidadesBonificadas : 0;
          const restantes = actual.limiteUsos === undefined ? Infinity : Math.max(0, actual.limiteUsos - actual.usosUsados + propias);
          const nuevo = descuentosPorUnidad({ tipo: "dosPorUno", valor: 0 }, item.precioUnitario, item.cantidad, previas, restantes);
          const antes = propio ? item.promo!.descuentoPorUnidad : [];
          if (nuevo.length !== antes.length || nuevo.some((d, k) => d !== antes[k])) {
            const bonificadas = nuevo.filter((d) => d > 0).length;
            const total = suma(nuevo);
            await ctx.db.patch(item._id, {
              promo: total > 0 ? { ...guardado, descuentoPorUnidad: nuevo, descuentoTotal: total, unidadesBonificadas: bonificadas } : undefined,
            });
            await ctx.db.patch(promoId, { usosUsados: Math.max(0, actual.usosUsados - propias + bonificadas) });
          }
        }
        previas += item.cantidad;
      }
    }
  }
}

/**
 * S8 S6: `items` were just voided (already patched `anulado`): their bonified units come back and the 2x1 pairs of their
 * sessions are recomputed (the free unit moves or disappears). Items without promo and without 2x1 count do nothing.
 */
export async function liberarPromosDeItems(ctx: Ctx, items: readonly Doc<"orderItems">[]): Promise<void> {
  const sesiones = new Set<Id<"tableSessions">>();
  for (const item of items) {
    if (item.promo === undefined && item.promosDosPorUno === undefined) continue;
    if (item.promo !== undefined) await devolverUsos(ctx, item.promo.promoId, item.promo.unidadesBonificadas);
    const order = await ctx.db.get(item.orderId);
    if (order?.sessionId !== undefined) sesiones.add(order.sessionId);
  }
  for (const sessionId of sesiones) await recontarDosPorUno(ctx, sessionId);
}

/**
 * S10 (L3f): the anfitrión benefit marks these items: they drop their promo and 2x1 count, give their uses back, and the
 * pairs of the others are recomputed. The 100 % discount then goes over their list price.
 */
export async function quitarPromosAnfitrion(ctx: Ctx, sessionId: Id<"tableSessions">, itemIds: readonly Id<"orderItems">[]): Promise<void> {
  for (const id of itemIds) {
    const item = await ctx.db.get(id);
    if (item === null || (item.promo === undefined && item.promosDosPorUno === undefined)) continue;
    if (item.promo !== undefined) await devolverUsos(ctx, item.promo.promoId, item.promo.unidadesBonificadas);
    await ctx.db.patch(id, { promo: undefined, promosDosPorUno: undefined });
  }
  await recontarDosPorUno(ctx, sessionId);
}
