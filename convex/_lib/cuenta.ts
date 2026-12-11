import type { Id } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";
import { cobrosDelPedido, enProcesoDelPedido, pedidoCobradoDirecto } from "./cobros";
import { itemsDeSesion } from "./comandas";
import { descuentoPorItem, descuentosAplicados } from "./descuentos";
import { coberturasActivas, cubrirEnOrden, fraccionDeUnidades, movimientosDeSesion, UNIDAD } from "./pagosSesion";
import { personasDeSesion, repartoPorPersona, type Reparto } from "./personas";
import { descuentoPromo, subtotal } from "./pedidos";
import { calcularTotales } from "./totales";

/**
 * cuenta-en-vivo S4-S7 S12: the bill of an open table session, calculated on the server.
 * Every send of the table is its own order (comandas-mozo L2), so the bill is the whole session.
 *
 * R3 (S6): the shape carries no payer, payment or access data, only what is paid. A voided
 * item (itself or by a cancelled order) has no amount, no motivo and no notes (S12).
 *
 * R4 (S7): `consumo - descuentos = pagado + enProceso + saldo`, always. `pagado` is the money
 * received net of refunds, `enProceso` the payments still `pending`/`processing`, and `saldo`
 * is what is left: it is derived, never clamped. A negative saldo means the table paid more
 * than it consumes (e.g. an item was voided after being paid): it stays visible as a credit
 * instead of being hidden at 0, so the identity never breaks.
 *
 * pago-en-mesa (ADR-010): `enProceso` also holds the active balance holds and the session payments in
 * process, `pagado` the session payments received. Their coverage of each order is derived here,
 * oldest order first (`cubrirEnOrden`), so an order is paid when its own payments plus that share
 * reach its total. A session credit nobody owes (over-coverage) shows as a negative saldo.
 *
 * pago-por-items (ADR-011): a payment by person or by items also records what it covers of each item
 * (`itemCoverage`: reserved → paid). An item is `pagado` when its item-level coverage is complete or its order is covered;
 * `enProceso` while a payment in course reserves part of it. The general payments (todo, partes, monto) cover what is NOT
 * item-covered: per order, the pool is what the session received minus what the items already got, poured oldest first
 * over what each order still owes after its own item-level coverage. The identity above never depends on this split.
 *
 * promos S4 S9 (ADR-013): an item created at a table carries the promo it got (`orderItems.promo`, a snapshot). The promo
 * money counts in `descuento` and in `descuentos` together with the staff discounts, which go over the price WITH promo
 * (`descuentoPorItem`), so `subtotal - descuento` is what the item costs everywhere (bill, payments by items, order totals).
 * `promo` is the detail of the applied promo, only present on an item that has one (RF2: staff see it; the diner does not).
 *
 * descuentos-puntuales S4 S5 S9: the `aplicado` discounts of the session reduce each item
 * (`descuento`, whole cents, computed on read with `allocate`) and so each order's `saldo`;
 * `descuentos` is their sum and `consumo` stays the undiscounted total.
 */
export type ItemCuenta =
  | { anulado: true; nombre: string; opciones: string[]; cantidad: number }
  | {
      anulado: false;
      nombre: string;
      opciones: string[];
      cantidad: number;
      precioUnitario: number;
      subtotal: number;
      /** S9: what the discounts take off this item (0 when it has none): its promo plus the staff discounts. */
      descuento: number;
      /** promos RF2: the promo applied when the item was loaded, and what it took off (part of `descuento`). */
      promo?: { nombre: string; tipo: "porcentaje" | "monto" | "dosPorUno"; valor: number; descuento: number };
      /** pago-por-items L18: the name of who ordered it (`orderItems.pedidoPor`); kept when the item is reassigned, absent when unknown. */
      pedidoPor?: string;
      /** promo-libre: present on the libre item itself (`cobro`) and on an item loaded "por la libre"; staff and diner both see it. */
      promoLibre?: { nombre: string; rol: "cobro" | "porLaLibre" };
      /** Fully paid: by item-level coverage, or because its order is covered by the table payments. */
      pagado: boolean;
      /**
       * pago-por-items (T2): the next four fields are always set by the server; they are optional in the type only so the
       * UI helpers and tests that build a bill by hand (before T3/T4 use them) keep compiling.
       * Part of it is reserved by a payment in course (no payer data).
       */
      enProceso?: boolean;
      /** The id to pick it in a payment by items. */
      itemId?: Id<"orderItems">;
      /** What is left to pay of it by items (net minus item-level coverage); 0 when paid or bonificado. */
      falta?: number;
      /** The fraction of the item still free to select (0/1 when none, paid or bonificado). */
      libre?: { numerador: number; denominador: number };
    };

export type Cuenta = {
  items: ItemCuenta[];
  consumo: number;
  descuentos: number;
  /**
   * promos-2x1-claro S5 L5: what each applied promo took off, one entry per promo (summed over its items), in order of
   * appearance; absent when no live item has a promo. It only explains part of `descuentos`; it never changes a total.
   * The diner gets it too (it overrides promos S12 for the lines; the per-item `promo` stays staff-only).
   */
  promos?: { nombre: string; tipo: "porcentaje" | "monto" | "dosPorUno"; descuento: number }[];
  pagado: number;
  enProceso: number;
  saldo: number;
  /**
   * pago-por-items S4: the bill grouped by person. Only present when the session has people, so
   * a table without them keeps the shape above. Like the rest, it never carries payer data (R3).
   */
  porPersona?: Reparto<Id<"sessionPersons">, Id<"orderItems">>;
};

/** pago-por-items: the item-level state of a live item (the quote and the reassignment guard read it). */
export type EstadoItem = {
  itemId: Id<"orderItems">;
  orderId: Id<"orders">;
  neto: number;
  /** Fully paid (item-level coverage complete, or its order covered). */
  pagado: boolean;
  /** Units paid / reserved at item level, and their exact amounts. */
  pagadoU: number;
  reservadoU: number;
  pagadoM: number;
  reservadoM: number;
  /** People whose own share of the item has a payment (reserved or paid). */
  personas: Id<"sessionPersons">[];
};

/** What one order of the session still owes (same terms as the session `saldo`). */
export type SaldoPedido = { orderId: Id<"orders">; cancelado: boolean; enProceso: number; saldo: number };

export async function cuentaDeSesion(db: DatabaseReader, sessionId: Id<"tableSessions">): Promise<Cuenta> {
  return (await cuentaDetallada(db, sessionId)).cuenta;
}

/** The bill and the item-level state behind it (`porItem`: the live items of the session). */
export async function cuentaDetallada(
  db: DatabaseReader,
  sessionId: Id<"tableSessions">,
): Promise<{ cuenta: Cuenta; porItem: Map<Id<"orderItems">, EstadoItem> }> {
  const { cuenta, filas, descuentoDe, porItem } = await cuentaConPedidos(db, sessionId);
  const personas = await personasDeSesion(db, sessionId);
  if (personas.length === 0) return { cuenta, porItem };
  const vivos = filas.flatMap((f, i) => {
    if (f.anulado) return [];
    const e = porItem.get(f.item._id)!;
    return [
      {
        itemId: f.item._id,
        nombre: f.item.nombre,
        opciones: f.item.variantes.map((x) => x.opcion),
        cantidad: f.item.cantidad,
        neto: subtotal(f.item) - descuentoDe[i],
        personaIds: f.item.personaIds ?? [],
        pagado: e.pagado,
        enProceso: e.reservadoU > 0,
        restante: Math.max(0, e.neto - e.pagadoM - e.reservadoM),
        cubiertas: e.personas,
      },
    ];
  });
  return { cuenta: { ...cuenta, porPersona: repartoPorPersona(personas.map((p) => ({ id: p._id, nombre: p.nombre })), vivos) }, porItem };
}

/**
 * The bill plus its split per order (T2 collects one payment per order). It is the same
 * aggregation as `cuentaDeSesion`: the per-order saldos add up to `cuenta.saldo`.
 */
export async function cuentaConPedidos(
  db: DatabaseReader,
  sessionId: Id<"tableSessions">,
): Promise<{
  cuenta: Cuenta;
  pedidos: SaldoPedido[];
  pagados: Set<Id<"orders">>;
  filas: Awaited<ReturnType<typeof itemsDeSesion>>;
  /** The discount taken off each row of `filas`. */
  descuentoDe: number[];
  /** pago-por-items: the item-level state of every live item (`pagado` includes its order being covered). */
  porItem: Map<Id<"orderItems">, EstadoItem>;
}> {
  const ctx = { db };
  const filas = await itemsDeSesion(db, sessionId);
  // S5: the discount of each row; an order's total is its items net of them.
  // promos S4: the promo of each live item first; the staff discounts were computed over the price with promo.
  const promoDe = filas.map((f) => (f.anulado ? 0 : descuentoPromo(f.item)));
  const descuentoDe = descuentoPorItem(await descuentosAplicados(db, sessionId), filas).map((d, i) => d + promoDe[i]);

  // Money per order (each order is paid on its own). `pagado` of an item: its order is fully
  // cobrado, net of refunds; a fully refunded order is not paid any more.
  const propios: {
    order: (typeof filas)[number]["order"];
    c: { cobrado: number; devuelto: number };
    enProcesoOrden: number;
    total: number;
  }[] = [];
  let cobrado = 0;
  let devuelto = 0;
  let enProceso = 0;
  for (const { order } of filas) {
    if (propios.some((p) => p.order._id === order._id)) continue;
    const c = await cobrosDelPedido(ctx, order._id);
    cobrado += c.cobrado;
    devuelto += c.devuelto;
    const enProcesoOrden = await enProcesoDelPedido(ctx, order._id);
    enProceso += enProcesoOrden;
    const total = filas.reduce(
      (a, f, i) => (f.order._id === order._id && !f.anulado ? a + subtotal(f.item) - descuentoDe[i] : a),
      0,
    );
    propios.push({ order, c, enProcesoOrden, total });
  }

  // pago-por-items: the item-level coverage of the live items (a voided item's money joins the general pool).
  const porItem = new Map<Id<"orderItems">, EstadoItem>();
  filas.forEach((f, i) => {
    if (f.anulado) return;
    porItem.set(f.item._id, {
      itemId: f.item._id,
      orderId: f.order._id,
      neto: subtotal(f.item) - descuentoDe[i],
      pagado: false,
      pagadoU: 0,
      reservadoU: 0,
      pagadoM: 0,
      reservadoM: 0,
      personas: [],
    });
  });
  for (const c of await coberturasActivas(db, sessionId)) {
    const e = porItem.get(c.itemId);
    if (e === undefined) continue;
    if (c.estado === "pagada") {
      e.pagadoU += c.unidades;
      e.pagadoM += c.monto;
    } else {
      e.reservadoU += c.unidades;
      e.reservadoM += c.monto;
    }
    if (c.personaId !== undefined) e.personas.push(c.personaId);
  }
  for (const e of porItem.values()) e.pagado = e.pagadoU >= UNIDAD;
  const itemPagadoDe = (orderId: Id<"orders">) => [...porItem.values()].reduce((a, e) => (e.orderId === orderId ? a + e.pagadoM : a), 0);

  // pago-en-mesa: session payments and holds, and the share of the received ones each order gets.
  const mesa = await movimientosDeSesion(db, sessionId);
  cobrado += mesa.cobrado;
  devuelto += mesa.devuelto;
  enProceso += mesa.enProceso;
  // What the items already got is not poured again; a refund that leaves less than the items hold shows as a larger saldo on the last order.
  const itemPagado = propios.map((p) => itemPagadoDe(p.order._id));
  const pool = mesa.cobrado - mesa.devuelto - itemPagado.reduce((a, b) => a + b, 0);
  const { cubierto, sobrante } = cubrirEnOrden(
    pool,
    propios.map((p, k) => p.total - (p.c.cobrado - p.c.devuelto) - itemPagado[k]),
  );

  const pedidos: SaldoPedido[] = [];
  const pagados = new Set<Id<"orders">>();
  for (const [k, { order, c, enProcesoOrden, total }] of propios.entries()) {
    const completo = c.cobrado === 0 /* legacy `cobradoEn` carries no amount */ || c.cobrado - c.devuelto >= total;
    const directo = completo && (await pedidoCobradoDirecto(ctx, order));
    const porSesion = cubierto[k] + itemPagado[k] > 0 && c.cobrado - c.devuelto + itemPagado[k] + cubierto[k] >= total;
    pedidos.push({
      orderId: order._id,
      cancelado: order.estado === "cancelado",
      enProceso: enProcesoOrden,
      // The session credit nobody owes (sobrante) lands on the last order, so the per-order saldos add up to the session's.
      saldo: total - (c.cobrado - c.devuelto) - itemPagado[k] - cubierto[k] - enProcesoOrden - (k === propios.length - 1 ? sobrante + Math.min(0, pool) : 0),
    });
    if (directo || porSesion) pagados.add(order._id);
  }
  // An item of a covered order is paid too (the order is the unit of the general payments).
  for (const e of porItem.values()) if (pagados.has(e.orderId)) e.pagado = true;

  // The split is already capped per item, so the sum is one exact discount (never above consumo).
  const descuentoTotal = descuentoDe.reduce((a, b) => a + b, 0);
  const t = calcularTotales({
    items: filas.map((f) => ({ subtotal: subtotal(f.item), anulado: f.anulado })),
    descuentos: descuentoTotal > 0 ? [{ tipo: "monto", valor: descuentoTotal }] : [],
    cobrado,
    devuelto,
  });

  const nombres = filas.some((f) => !f.anulado && f.item.pedidoPor !== undefined)
    ? new Map((await personasDeSesion(db, sessionId)).map((p) => [p._id, p.nombre]))
    : new Map<Id<"sessionPersons">, string>();
  const items = filas.map(({ order, item, anulado }, i): ItemCuenta => {
    const base = { nombre: item.nombre, opciones: item.variantes.map((x) => x.opcion), cantidad: item.cantidad };
    if (anulado) return { anulado: true, ...base };
    return {
      anulado: false,
      ...base,
      precioUnitario: item.precioUnitario,
      subtotal: subtotal(item),
      descuento: descuentoDe[i],
      ...(item.pedidoPor !== undefined && nombres.has(item.pedidoPor) ? { pedidoPor: nombres.get(item.pedidoPor) } : {}),
      ...(promoDe[i] > 0 ? { promo: { nombre: item.promo!.nombre, tipo: item.promo!.tipo, valor: item.promo!.valor, descuento: promoDe[i] } } : {}),
      ...(item.libre === undefined ? {} : { promoLibre: { nombre: item.libre.nombre, rol: item.libre.rol } }),
      pagado: porItem.get(item._id)!.pagado,
      enProceso: porItem.get(item._id)!.reservadoU > 0,
      itemId: item._id,
      ...libreDe(porItem.get(item._id)!),
    };
  });

  // promos-2x1-claro S5 L5: one entry per promo, from the item snapshots (no schema change).
  const porPromo = new Map<Id<"promos">, NonNullable<Cuenta["promos"]>[number]>();
  filas.forEach((f, i) => {
    if (f.anulado || promoDe[i] <= 0) return;
    const { promoId, nombre, tipo } = f.item.promo!;
    const e = porPromo.get(promoId);
    if (e === undefined) porPromo.set(promoId, { nombre, tipo, descuento: promoDe[i] });
    else e.descuento += promoDe[i];
  });

  return {
    cuenta: {
      items,
      consumo: t.consumo,
      descuentos: t.descuentos,
      ...(porPromo.size > 0 ? { promos: [...porPromo.values()] } : {}),
      pagado: cobrado - devuelto,
      enProceso,
      saldo: t.saldo - enProceso,
    },
    pedidos,
    pagados,
    filas,
    descuentoDe,
    porItem,
  };
}

/** What is left to pay of an item by items, and the fraction of it still free (nothing when paid or bonificado). */
function libreDe(e: EstadoItem): { falta: number; libre: { numerador: number; denominador: number } } {
  if (e.pagado || e.neto <= 0) return { falta: 0, libre: { numerador: 0, denominador: 1 } };
  return {
    falta: Math.max(0, e.neto - e.pagadoM - e.reservadoM),
    libre: fraccionDeUnidades(UNIDAD - e.pagadoU - e.reservadoU),
  };
}
