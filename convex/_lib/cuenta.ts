import type { Id } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";
import { cobrosDelPedido, enProcesoDelPedido, pedidoCobradoDirecto } from "./cobros";
import { itemsDeSesion } from "./comandas";
import { descuentoPorItem, descuentosAplicados } from "./descuentos";
import { cubrirEnOrden, movimientosDeSesion } from "./pagosSesion";
import { personasDeSesion, repartoPorPersona, type Reparto } from "./personas";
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
 * pago-en-mesa (ADR-010): `enProceso` also holds the active balance holds and the session payments in
 * process, `pagado` the session payments received. Their coverage of each order is derived here,
 * oldest order first (`cubrirEnOrden`), so an order is paid when its own payments plus that share
 * reach its total. A session credit nobody owes (over-coverage) shows as a negative saldo.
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
  /**
   * pago-por-items S4: the bill grouped by person. Only present when the session has people, so
   * a table without them keeps the shape above. Like the rest, it never carries payer data (R3).
   */
  porPersona?: Reparto<Id<"sessionPersons">, Id<"orderItems">>;
};

/** What one order of the session still owes (same terms as the session `saldo`). */
export type SaldoPedido = { orderId: Id<"orders">; cancelado: boolean; enProceso: number; saldo: number };

export async function cuentaDeSesion(db: DatabaseReader, sessionId: Id<"tableSessions">): Promise<Cuenta> {
  const { cuenta, filas, descuentoDe, pagados } = await cuentaConPedidos(db, sessionId);
  const personas = await personasDeSesion(db, sessionId);
  if (personas.length === 0) return cuenta;
  const vivos = filas.flatMap((f, i) =>
    f.anulado
      ? []
      : [
          {
            itemId: f.item._id,
            nombre: f.item.nombre,
            opciones: f.item.variantes.map((x) => x.opcion),
            cantidad: f.item.cantidad,
            neto: subtotal(f.item) - descuentoDe[i],
            personaIds: f.item.personaIds ?? [],
            pagado: pagados.has(f.order._id),
          },
        ],
  );
  return { ...cuenta, porPersona: repartoPorPersona(personas.map((p) => ({ id: p._id, nombre: p.nombre })), vivos) };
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
}> {
  const ctx = { db };
  const filas = await itemsDeSesion(db, sessionId);
  // S5: the discount of each row; an order's total is its items net of them.
  const descuentoDe = descuentoPorItem(await descuentosAplicados(db, sessionId), filas);

  // Money per order (each order is paid on its own). `pagado` of an item: its order is fully
  // cobrado, net of refunds; a fully refunded order is not paid any more.
  const ordenes = new Map<Id<"orders">, { pagado: boolean }>();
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

  // pago-en-mesa: session payments and holds, and the share of the received ones each order gets.
  const mesa = await movimientosDeSesion(db, sessionId);
  cobrado += mesa.cobrado;
  devuelto += mesa.devuelto;
  enProceso += mesa.enProceso;
  const { cubierto, sobrante } = cubrirEnOrden(
    mesa.cobrado - mesa.devuelto,
    propios.map((p) => p.total - (p.c.cobrado - p.c.devuelto)),
  );

  const pedidos: SaldoPedido[] = [];
  const pagados = new Set<Id<"orders">>();
  for (const [k, { order, c, enProcesoOrden, total }] of propios.entries()) {
    const completo = c.cobrado === 0 /* legacy `cobradoEn` carries no amount */ || c.cobrado - c.devuelto >= total;
    const directo = completo && (await pedidoCobradoDirecto(ctx, order));
    const porSesion = cubierto[k] > 0 && c.cobrado - c.devuelto + cubierto[k] >= total;
    pedidos.push({
      orderId: order._id,
      cancelado: order.estado === "cancelado",
      enProceso: enProcesoOrden,
      // The session credit nobody owes (sobrante) lands on the last order, so the per-order saldos add up to the session's.
      saldo: total - (c.cobrado - c.devuelto) - cubierto[k] - enProcesoOrden - (k === propios.length - 1 ? sobrante : 0),
    });
    ordenes.set(order._id, { pagado: directo || porSesion });
    if (directo || porSesion) pagados.add(order._id);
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
    pagados,
    filas,
    descuentoDe,
  };
}
