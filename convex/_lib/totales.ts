import { allocate } from "./allocate";
import { accessError } from "./errors";

/**
 * Domain functions of an order's money (pedidos-core S4, S8, S11). Amounts are integer
 * cents. Discounts are a parameter: the `discounts` table arrives with
 * descuentos-puntuales (L2), so orders pass none today.
 */
export type Descuento = { tipo: "porcentaje"; valor: number } | { tipo: "monto"; valor: number };

/** Amount of one discount over `base`: a percentage (0–100) rounds to the nearest cent. */
export function montoDescuento(base: number, descuento: Descuento): number {
  const { tipo, valor } = descuento;
  if (tipo === "porcentaje") {
    if (!Number.isFinite(valor) || valor < 0 || valor > 100) throw accessError("INVALID_INPUT");
    return Math.round((base * valor) / 100);
  }
  if (!Number.isSafeInteger(valor) || valor < 0) throw accessError("INVALID_INPUT");
  return valor;
}

/**
 * R4: an order discount split among its non-voided items with `allocate`; the parts add
 * up exactly to the discount, capped at what the items are worth.
 */
export function repartirDescuento(descuento: Descuento, subtotales: readonly number[]): number[] {
  const consumo = subtotales.reduce((a, b) => a + b, 0);
  return allocate(Math.min(montoDescuento(consumo, descuento), consumo), subtotales);
}

export type Totales = {
  consumo: number;
  descuentos: number;
  total: number;
  cobrado: number;
  devuelto: number;
  saldo: number;
};

/**
 * RF4/R3: consumo = non-voided items; each discount applies to consumo (they do not
 * compound) and together never exceed it, so total ≥ 0. Saldo keeps the invariant of
 * docs/testing.md: consumo − descuentos = cobrado − devuelto + saldo.
 */
export function calcularTotales(input: {
  items: readonly { subtotal: number; anulado: boolean }[];
  descuentos: readonly Descuento[];
  cobrado: number;
  devuelto: number;
}): Totales {
  const consumo = input.items.filter((i) => !i.anulado).reduce((a, i) => a + i.subtotal, 0);
  const pedidos = input.descuentos.reduce((a, d) => a + montoDescuento(consumo, d), 0);
  const descuentos = Math.min(pedidos, consumo);
  const total = consumo - descuentos;
  return {
    consumo,
    descuentos,
    total,
    cobrado: input.cobrado,
    devuelto: input.devuelto,
    saldo: total - input.cobrado + input.devuelto,
  };
}
