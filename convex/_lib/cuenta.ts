import type { Id } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";
import { cobrosDelPedido, enProcesoDelPedido, pedidoCobrado } from "./cobros";
import { itemsDeSesion } from "./comandas";
import { descuentoPorItem, descuentosAplicados } from "./descuentos";
import { subtotal } from "./pedidos";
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
      /** S9: what the discounts take off this item (0 when it has none). */
      descuento: number;
      pagado: boolean;
    };

export type Cuenta = {
  items: ItemCuenta[];
  consumo: number;
  descuentos: number;
  pagado: number;
  enProceso: number;
  saldo: number;
};

/** What one order of the session still owes (same terms as the session `saldo`). */
export type SaldoPedido = { orderId: Id<"orders">; cancelado: boolean; enProceso: number; saldo: number };

export async function cuentaDeSesion(db: DatabaseReader, sessionId: Id<"tableSessions">): Promise<Cuenta> {
  return (await cuentaConPedidos(db, sessionId)).cuenta;
}

/**
 * The bill plus its split per order (T2 collects one payment per order). It is the same
 * aggregation as `cuentaDeSesion`: the per-order saldos add up to `cuenta.saldo`.
 */
export async function cuentaConPedidos(
  db: DatabaseReader,
  sessionId: Id<"tableSessions">,
): Promise<{ cuenta: Cuenta; pedidos: SaldoPedido[] }> {
  const ctx = { db };
  const filas = await itemsDeSesion(db, sessionId);
  // S5: the discount of each row; an order's total is its items net of them.
  const descuentoDe = descuentoPorItem(await descuentosAplicados(db, sessionId), filas);

  // Money per order (each order is paid on its own). `pagado` of an item: its order is fully
  // cobrado, net of refunds; a fully refunded order is not paid any more.
  const ordenes = new Map<Id<"orders">, { pagado: boolean }>();
  const pedidos: SaldoPedido[] = [];
  let cobrado = 0;
  let devuelto = 0;
  let enProceso = 0;
  for (const { order } of filas) {
    if (ordenes.has(order._id)) continue;
    const c = await cobrosDelPedido(ctx, order._id);
    cobrado += c.cobrado;
    devuelto += c.devuelto;
    const enProcesoOrden = await enProcesoDelPedido(ctx, order._id);
    enProceso += enProcesoOrden;
    const total = filas.reduce(
      (a, f, i) => (f.order._id === order._id && !f.anulado ? a + subtotal(f.item) - descuentoDe[i] : a),
      0,
    );
    const completo = c.cobrado === 0 /* legacy `cobradoEn` carries no amount */ || c.cobrado - c.devuelto >= total;
    pedidos.push({
      orderId: order._id,
      cancelado: order.estado === "cancelado",
      enProceso: enProcesoOrden,
      saldo: total - (c.cobrado - c.devuelto) - enProcesoOrden,
    });
    ordenes.set(order._id, { pagado: completo && (await pedidoCobrado(ctx, order)) });
  }

  // The split is already capped per item, so the sum is one exact discount (never above consumo).
  const descuentoTotal = descuentoDe.reduce((a, b) => a + b, 0);
  const t = calcularTotales({
    items: filas.map((f) => ({ subtotal: subtotal(f.item), anulado: f.anulado })),
    descuentos: descuentoTotal > 0 ? [{ tipo: "monto", valor: descuentoTotal }] : [],
    cobrado,
    devuelto,
  });

  const items = filas.map(({ order, item, anulado }, i): ItemCuenta => {
    const base = { nombre: item.nombre, opciones: item.variantes.map((x) => x.opcion), cantidad: item.cantidad };
    if (anulado) return { anulado: true, ...base };
    return {
      anulado: false,
      ...base,
      precioUnitario: item.precioUnitario,
      subtotal: subtotal(item),
      descuento: descuentoDe[i],
      pagado: ordenes.get(order._id)!.pagado,
    };
  });

  return {
    cuenta: {
      items,
      consumo: t.consumo,
      descuentos: t.descuentos,
      pagado: cobrado - devuelto,
      enProceso,
      saldo: t.saldo - enProceso,
    },
    pedidos,
  };
}
