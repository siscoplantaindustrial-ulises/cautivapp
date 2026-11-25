import type { Id } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";
import { cobrosDelPedido, enProcesoDelPedido, pedidoCobrado } from "./cobros";
import { itemsDeSesion } from "./comandas";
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

export async function cuentaDeSesion(db: DatabaseReader, sessionId: Id<"tableSessions">): Promise<Cuenta> {
  const ctx = { db };
  const filas = await itemsDeSesion(db, sessionId);

  // Money per order (each order is paid on its own). `pagado` of an item: its order is fully
  // cobrado, net of refunds; a fully refunded order is not paid any more.
  const ordenes = new Map<Id<"orders">, { pagado: boolean }>();
  let cobrado = 0;
  let devuelto = 0;
  let enProceso = 0;
  for (const { order } of filas) {
    if (ordenes.has(order._id)) continue;
    const c = await cobrosDelPedido(ctx, order._id);
    cobrado += c.cobrado;
    devuelto += c.devuelto;
    enProceso += await enProcesoDelPedido(ctx, order._id);
    const total = filas
      .filter((f) => f.order._id === order._id && !f.anulado)
      .reduce((a, f) => a + subtotal(f.item), 0);
    const completo = c.cobrado === 0 /* legacy `cobradoEn` carries no amount */ || c.cobrado - c.devuelto >= total;
    ordenes.set(order._id, { pagado: completo && (await pedidoCobrado(ctx, order)) });
  }

  const t = calcularTotales({
    items: filas.map((f) => ({ subtotal: subtotal(f.item), anulado: f.anulado })),
    descuentos: [],
    cobrado,
    devuelto,
  });

  const items = filas.map(({ order, item, anulado }): ItemCuenta => {
    const base = { nombre: item.nombre, opciones: item.variantes.map((x) => x.opcion), cantidad: item.cantidad };
    if (anulado) return { anulado: true, ...base };
    return {
      anulado: false,
      ...base,
      precioUnitario: item.precioUnitario,
      subtotal: subtotal(item),
      pagado: ordenes.get(order._id)!.pagado,
    };
  });

  return {
    items,
    consumo: t.consumo,
    descuentos: t.descuentos,
    pagado: cobrado - devuelto,
    enProceso,
    saldo: t.saldo - enProceso,
  };
}
