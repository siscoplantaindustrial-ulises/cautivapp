import { v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader, DatabaseWriter } from "../_generated/server";
import { itemsDeSesion } from "./comandas";
import { getConfiguracion } from "./configuracion";
import { pedidosCobrados } from "./descuentos";
import { coberturasActivas } from "./pagosSesion";
import { accessError } from "./errors";
import { PEDIDO_MSG, type NuevoItem } from "./pedidos";
import { cubre, descuentosPorUnidad, dosPorUnoAplica, enFranja, evaluarPromo, type PromoMotor, type TipoPromoAutomatica } from "./promos";

/**
 * promos T2 (S2-S10, ADR-013): the I/O around the pure engine of `_lib/promos.ts`. When an item is created at a table
 * session (mesa channel only: the waiter's comanda and the items added to a mesa order) the active promos are
 * evaluated at the load instant in the bar's zone and the winner is stored on the item as a snapshot; the promo's
 * `usosUsados` moves in the same mutation, so Convex's transaction makes the count atomic. Take-away and viandas
 * never call this module.
 */

type Ctx = { db: DatabaseWriter };
type Promo = Doc<"promos">;
/** A promo of a type the automatic engine applies (never a `libre`). */
type PromoAutomatica = Omit<Promo, "tipo"> & { tipo: TipoPromoAutomatica };

const suma = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

const aMotor = (p: PromoAutomatica, usosUsados: number): PromoMotor => ({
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

const snapshot = (p: PromoAutomatica, descuentoPorUnidad: number[]): NonNullable<Doc<"orderItems">["promo"]> => ({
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
  // promo-libre: a libre is never an automatic promo (it is loaded explicitly, see `cargarLibre`).
  const activas = (await ctx.db.query("promos").withIndex("by_estado", (q) => q.eq("estado", "activa")).collect()).filter(
    (p): p is PromoAutomatica => p.eliminada !== true && p.tipo !== "libre",
  );
  if (activas.length === 0) return items;
  const { zonaHoraria } = await getConfiguracion(ctx);
  const usos = new Map(activas.map((p) => [p._id, p.usosUsados]));
  const cargados: { productId?: Id<"products">; cantidad: number; promosDosPorUno?: Id<"promos">[] }[] = (await itemsDeSesion(ctx.db, sessionId))
    .filter((f) => !f.anulado)
    .map((f) => f.item);
  const previasDe = (promoId: Id<"promos">, productId: Id<"products">) =>
    suma(cargados.filter((i) => i.productId === productId && i.promosDosPorUno?.includes(promoId) === true).map((i) => i.cantidad));

  const out: NuevoItem[] = [];
  for (const item of items) {
    // promo-libre L3d: an item "por la libre" gets no other promo and counts for no 2x1 pair.
    if (item.libre !== undefined || item.productId === undefined) {
      out.push(item);
      continue;
    }
    const producto = (await ctx.db.get(item.productId))!;
    const datos = { productId: item.productId, categoryId: producto.categoryId, precioUnitario: item.precioUnitario, cantidad: item.cantidad };
    let mejor: { promo: PromoAutomatica; porUnidad: number[]; total: number } | null = null;
    const pares: Id<"promos">[] = [];
    // A half portion only takes percentage promos: a fixed amount is meant for a whole dish and a 2x1 never pairs halves.
    for (const p of item.media === true ? activas.filter((a) => a.tipo === "porcentaje") : activas) {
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
    (p): p is PromoAutomatica => p.eliminada !== true && p.tipo === "dosPorUno",
  );
  if (activas.length === 0) return [];
  const { zonaHoraria } = await getConfiguracion({ db });
  const productos = (await db.query("products").collect()).filter((p) => p.activo && p.eliminada !== true);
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
    for (const i of vivos) {
      // Only product items carry a 2x1 count (the libre item has no product).
      if (i.productId !== undefined && i.promosDosPorUno?.includes(promoId) === true) grupos.set(i.productId, [...(grupos.get(i.productId) ?? []), i]);
    }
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

// ---------------------------------------------------------------- promo-libre (ADR-013)

/** The libre items of a comanda: the waiter loads the libre for `cantidad` people (the price per person is the promo's `valor`). */
export const cargaLibre = v.object({ promoId: v.id("promos"), cantidad: v.number() });
export type CargaLibre = typeof cargaLibre.type;
/** An item of a comanda the waiter marks "va por la libre". */
export const marcaPorLaLibre = { porLaLibre: v.optional(v.boolean()) };

export const LIBRE_MSG = {
  noExiste: "Esa promo libre no existe.",
  sinLibre: "La mesa no tiene la libre cargada: cargala antes de marcar ítems «por la libre».",
  noElegible: (producto: string, libre: string) => `"${producto}" no entra en la libre "${libre}".`,
  fueraDeHorario: (libre: string) => `La libre "${libre}" está fuera de su horario.`,
  inactiva: (libre: string) => `La libre "${libre}" no está activa.`,
  anular: "No se puede anular la libre: la mesa tiene ítems cargados «por la libre». Anulá primero esos ítems.",
} as const;

/** Whether the libre can take new loads now: alive, `activa`, and inside its day and window in the bar's zone. */
async function asegurarLibreVigente(ctx: Ctx, p: Promo | null, ahora: number): Promise<Promo> {
  if (p === null || p.tipo !== "libre") throw accessError("CONFLICT", LIBRE_MSG.noExiste);
  if (p.eliminada === true || p.estado !== "activa") throw accessError("CONFLICT", LIBRE_MSG.inactiva(p.nombre));
  const { zonaHoraria } = await getConfiguracion(ctx);
  if (!enFranja(aMotorLibre(p), ahora, zonaHoraria)) throw accessError("CONFLICT", LIBRE_MSG.fueraDeHorario(p.nombre));
  return p;
}
const aMotorLibre = (p: Promo) => ({ vigenciaDesde: p.vigenciaDesde, vigenciaHasta: p.vigenciaHasta, dias: p.dias, horaDesde: p.horaDesde, horaHasta: p.horaHasta });

/**
 * promo-libre L3b: the libre items of the comanda, one per entry: fixed price per person, quantity = people, nothing to prepare
 * (no sector, born `entregado`). The promo must be live, `activa` and inside its window. Nothing is written here.
 */
export async function armarLibres(ctx: Ctx, libres: readonly CargaLibre[], ahora: number): Promise<NuevoItem[]> {
  const out: NuevoItem[] = [];
  for (const l of libres) {
    if (!Number.isInteger(l.cantidad) || l.cantidad < 1 || l.cantidad > 99) throw accessError("INVALID_INPUT", PEDIDO_MSG.cantidad);
    const p = await asegurarLibreVigente(ctx, await ctx.db.get(l.promoId), ahora);
    out.push({
      nombre: p.nombre,
      variantes: [],
      precioUnitario: p.valor,
      cantidad: l.cantidad,
      sectores: [],
      estadoPreparacion: "entregado",
      anulado: false,
      libre: { promoId: p._id, nombre: p.nombre, rol: "cobro" },
    });
  }
  return out;
}

/**
 * promo-libre L3c: the items marked "por la libre" (`marcados[i]` is true for `items[i]`) go out at $0 with the snapshot of the
 * libre. The table needs a live libre item (already in the session or in `nuevas`, the libre items of this same comanda) whose
 * promo covers the product, is `activa` and is inside its window; otherwise CONFLICT. Reads only: call it before any write.
 */
export async function marcarPorLaLibre(
  ctx: Ctx,
  sessionId: Id<"tableSessions">,
  items: NuevoItem[],
  marcados: readonly boolean[],
  nuevas: readonly NuevoItem[],
  ahora: number,
): Promise<NuevoItem[]> {
  if (!marcados.some(Boolean)) return items;
  const promoIds = new Set<Id<"promos">>();
  for (const f of await itemsDeSesion(ctx.db, sessionId)) if (!f.anulado && f.item.libre?.rol === "cobro") promoIds.add(f.item.libre.promoId);
  for (const n of nuevas) if (n.libre !== undefined) promoIds.add(n.libre.promoId);
  const out: NuevoItem[] = [];
  for (const [i, item] of items.entries()) {
    if (!marcados[i]) {
      out.push(item);
      continue;
    }
    if (promoIds.size === 0) throw accessError("CONFLICT", LIBRE_MSG.sinLibre);
    const producto = (await ctx.db.get(item.productId!))!;
    const libres: Promo[] = [];
    for (const id of promoIds) libres.push((await ctx.db.get(id))!);
    const cubren = libres.filter((p) => cubre(p, item.productId!, producto.categoryId));
    if (cubren.length === 0) throw accessError("CONFLICT", LIBRE_MSG.noElegible(item.nombre, libres[0].nombre));
    // The first covering libre that is open now wins; with none open, the error names the first one.
    let elegida: Promo | null = null;
    let error: unknown = null;
    for (const p of cubren) {
      try {
        elegida = await asegurarLibreVigente(ctx, p, ahora);
        break;
      } catch (e) {
        error ??= e;
      }
    }
    if (elegida === null) throw error;
    out.push({ ...item, precioUnitario: 0, libre: { promoId: elegida._id, nombre: elegida.nombre, rol: "porLaLibre" } });
  }
  return out;
}

/**
 * promo-libre: everything a mesa comanda needs between building its items and inserting them. Returns the items to insert in order
 * (the engine's promos applied, the "por la libre" ones at $0) and the libre items (`libres`, one per entry). All checks happen
 * here, before any write, so a rejected load leaves the table and the promo counters untouched.
 */
export async function prepararCargaMesa(
  ctx: Ctx,
  sessionId: Id<"tableSessions">,
  armados: NuevoItem[],
  marcados: readonly boolean[],
  libres: readonly CargaLibre[],
  ahora: number,
): Promise<{ items: NuevoItem[]; libres: NuevoItem[] }> {
  const nuevas = await armarLibres(ctx, libres, ahora);
  const conMarcas = await marcarPorLaLibre(ctx, sessionId, armados, marcados, nuevas, ahora);
  return { items: await aplicarPromosMesa(ctx, sessionId, conMarcas, ahora), libres: nuevas };
}

/**
 * promo-libre L3h (L4): voiding `items` must not leave active "por la libre" items of a libre without a libre item that charges
 * for it. Rejects with CONFLICT when it would. Reads only. Not used by the automatic void on table close, which voids everything.
 */
export async function asegurarLibreAnulable(ctx: Ctx, items: readonly Doc<"orderItems">[]): Promise<void> {
  const cobros = items.filter((i) => i.libre?.rol === "cobro");
  if (cobros.length === 0) return;
  const ids = new Set(items.map((i) => i._id));
  const sesiones = new Set<Id<"tableSessions">>();
  for (const i of cobros) {
    const order = await ctx.db.get(i.orderId);
    if (order?.sessionId !== undefined) sesiones.add(order.sessionId);
  }
  for (const sessionId of sesiones) {
    const vivos = (await itemsDeSesion(ctx.db, sessionId)).filter((f) => !f.anulado && !ids.has(f.item._id)).map((f) => f.item);
    for (const promoId of new Set(cobros.map((i) => i.libre!.promoId))) {
      const quedaCobro = vivos.some((i) => i.libre?.rol === "cobro" && i.libre.promoId === promoId);
      if (!quedaCobro && vivos.some((i) => i.libre?.rol === "porLaLibre" && i.libre.promoId === promoId)) {
        throw accessError("CONFLICT", LIBRE_MSG.anular);
      }
    }
  }
}

/**
 * promo-libre L3a: the libres the waiter can load now (`activa`, not deleted, inside their day and window in the bar's zone), with
 * what each covers, so the comanda offers them and the "va por la libre" toggle only on eligible products.
 */
export async function libresVigentes(db: DatabaseReader, ahora: number) {
  const { zonaHoraria } = await getConfiguracion({ db });
  const activas = await db.query("promos").withIndex("by_estado", (q) => q.eq("estado", "activa")).collect();
  return activas
    .filter((p) => p.tipo === "libre" && p.eliminada !== true && enFranja(aMotorLibre(p), ahora, zonaHoraria))
    .map((p) => ({
      promoId: p._id,
      nombre: p.nombre,
      valor: p.valor,
      alcance: p.alcance,
      ...(p.productIds === undefined ? {} : { productIds: p.productIds }),
      ...(p.categoryIds === undefined ? {} : { categoryIds: p.categoryIds }),
    }));
}

/** The snapshot of the libre an item carries, as the queries expose it (`null` for any other item). */
export const libreDeItem = (i: Pick<Doc<"orderItems">, "libre">) => (i.libre === undefined ? null : { nombre: i.libre.nombre, rol: i.libre.rol });
