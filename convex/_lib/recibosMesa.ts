import type { Doc } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";
import { cuentaConPedidos } from "./cuenta";
import { pagosDeSesion } from "./pagosSesion";
import { descuentoPromo, subtotal } from "./pedidos";

/**
 * recibo-mesa (S1 S2): what the receipt of a table payment lists, read from the registered payment and the
 * snapshots of the order items (never from the carta, recibo-pdf R5):
 * - full bill (`todo`): every consumption at its price; staff discounts and promos apart (L3);
 * - by items / person: only what its coverage rows say, at the amount the payment paid for each;
 * - equal parts: one line "Parte X de N · Mesa M";
 * - a loose amount (also a payment without `forma`): one line "Pago parcial · Mesa M".
 * Line totals add up to `pago.monto`, except a full bill paid after other payments (then it lists the whole bill).
 */

type Linea = Doc<"recibos">["lineas"][number];
export type DatosMesa = { mesa: number; lineas: Linea[]; propina?: number; descuento?: number; promo?: number; pagadoAntes?: number };

export const COBRADOS: readonly Doc<"payments">["estado"][] = ["approved", "partially_refunded", "refunded"];

const unaLinea = (nombre: string, monto: number): Linea => ({ nombre, variantes: [], cantidad: 1, precioUnitario: monto, total: monto });

/** The 1-based position of an equal-part payment among the received equal-part payments of its table, oldest first. */
async function posicionDeParte(db: DatabaseReader, pago: Doc<"payments">): Promise<number> {
  const partes = (await pagosDeSesion(db, pago.sessionId!))
    .filter((p) => p.forma === "partes" && COBRADOS.includes(p.estado))
    .sort((a, b) => a.creadoEn - b.creadoEn || a._creationTime - b._creationTime);
  return partes.findIndex((p) => p._id === pago._id) + 1;
}

/** What the earlier received payments of the table had paid (no tips), net of their refunds as the saldo counts them (L5). */
async function pagadoAntesDe(db: DatabaseReader, pago: Doc<"payments">): Promise<number> {
  let total = 0;
  for (const p of await pagosDeSesion(db, pago.sessionId!)) {
    if (p._id === pago._id || !COBRADOS.includes(p.estado)) continue;
    if (p.creadoEn > pago.creadoEn || (p.creadoEn === pago.creadoEn && p._creationTime > pago._creationTime)) continue;
    total += p.monto;
    for (const r of await db.query("refunds").withIndex("by_payment", (q) => q.eq("paymentId", p._id)).collect()) if (r.estado !== "rejected") total -= r.monto;
  }
  return total;
}

async function lineasPorCobertura(db: DatabaseReader, pago: Doc<"payments">): Promise<Linea[]> {
  const filas = (await db.query("itemCoverage").withIndex("by_hold", (q) => q.eq("holdId", pago.balanceHoldId!)).collect()).filter(
    (c) => c.estado !== "liberada",
  );
  const lineas: Linea[] = [];
  for (const c of filas) {
    const item = await db.get(c.itemId);
    if (item === null) continue;
    const entero = c.numerador === c.denominador;
    lineas.push({
      nombre: item.nombre,
      variantes: [...item.variantes.map((x) => `${x.grupo}: ${x.opcion}`), ...(entero ? [] : [`${c.numerador}/${c.denominador}`])],
      cantidad: entero ? item.cantidad : 1,
      precioUnitario: entero ? Math.round(c.monto / item.cantidad) : c.monto,
      total: c.monto,
    });
  }
  return lineas;
}

export async function lineasDeTodo(db: DatabaseReader, sessionId: NonNullable<Doc<"payments">["sessionId"]>) {
  const { filas, descuentoDe } = await cuentaConPedidos(db, sessionId);
  let promo = 0;
  let descuento = 0;
  const lineas: Linea[] = [];
  filas.forEach((f, i) => {
    if (f.anulado) return;
    lineas.push({
      nombre: f.item.nombre,
      variantes: f.item.variantes.map((x) => `${x.grupo}: ${x.opcion}`),
      cantidad: f.item.cantidad,
      precioUnitario: f.item.precioUnitario,
      total: subtotal(f.item),
    });
    const p = descuentoPromo(f.item);
    promo += p;
    descuento += descuentoDe[i] - p;
  });
  return { lineas, promo, descuento };
}

export async function datosReciboMesa(db: DatabaseReader, pago: Doc<"payments">): Promise<DatosMesa | null> {
  if (pago.sessionId === undefined) return null;
  const sesion = await db.get(pago.sessionId);
  const mesa = sesion === null ? null : await db.get(sesion.tableId);
  if (sesion === null || mesa === null) return null;
  const base = { mesa: mesa.numero, ...(pago.propina !== undefined ? { propina: pago.propina } : {}) };

  if (pago.forma === "todo") {
    const { lineas, promo, descuento } = await lineasDeTodo(db, pago.sessionId);
    const antes = await pagadoAntesDe(db, pago);
    return { ...base, lineas, ...(promo > 0 ? { promo } : {}), ...(descuento > 0 ? { descuento } : {}), ...(antes !== 0 ? { pagadoAntes: antes } : {}) };
  }
  if ((pago.forma === "items" || pago.forma === "persona") && pago.balanceHoldId !== undefined) {
    const lineas = await lineasPorCobertura(db, pago);
    // Saldo manda: a selection cut by the saldo may leave no line; the amount is then a plain partial payment.
    if (lineas.length > 0) return { ...base, lineas };
  }
  if (pago.forma === "partes" && sesion.division !== undefined) {
    const x = await posicionDeParte(db, pago);
    if (x > 0) return { ...base, lineas: [unaLinea(`Parte ${x} de ${sesion.division.partes} · Mesa ${mesa.numero}`, pago.monto)] };
  }
  return { ...base, lineas: [unaLinea(`Pago parcial · Mesa ${mesa.numero}`, pago.monto)] };
}
