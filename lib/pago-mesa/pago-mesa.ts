import { parsearPesos } from "@/lib/carta/dinero";

/**
 * pago-en-mesa T4: pure view logic of the diner's payment (S1 S3 S8 S12 S13). The client only
 * picks forma / parts / amount and the tip; every amount that is charged comes from the server
 * (`pagosMesa:cotizar`, R1). Here: tip options, state → view mappings and the stored in-flight payment.
 */

export type Forma = "todo" | "partes" | "monto";

/** Shape of `pagosMesa:estado` (S12). */
export type EstadoMesa = {
  saldo: number;
  disponible: number;
  reservado: number;
  enProceso: number;
  pagada: boolean;
  division: { partes: number; pagadas: number; enCurso: number; faltan: number } | null;
  /** pago-por-items S12: the people of the table. Optional: an older answer without it keeps the old range (2 to 30). */
  comensales?: number;
};

/** S3 (pago-por-items S12): most parts an equal split can have. */
export const PARTES_MAX = 30;

/** S12: equal parts go from 2 to min(30, comensales); without the count, the old 30. */
export const partesMaximas = (comensales: number | undefined): number => Math.min(PARTES_MAX, comensales ?? PARTES_MAX);

/** S12: "Partes iguales" is offered only when the table can split (2+ comensales), or already has a split. */
export const puedeDividirEnPartes = (e: Pick<EstadoMesa, "comensales" | "division"> | null): boolean =>
  e === null || e.division !== null || partesMaximas(e.comensales) >= 2;

/** S12: a whole number of parts from 2 to the table's maximum. */
export const partesValidas = (n: number, comensales: number | undefined): boolean => Number.isInteger(n) && n >= 2 && n <= partesMaximas(comensales);

/** S8 (L2): suggested tips, in percent of the monto. */
export const PROPINAS_SUGERIDAS = [0, 10, 15] as const;

/** Tip suggestion in whole cents, kept apart from the monto. The server validates it (≤ 100 % of the monto). */
export const propinaSugerida = (monto: number, pct: number): number => Math.round((monto * pct) / 100);

export type EleccionPropina = { tipo: "pct"; pct: number } | { tipo: "libre"; texto: string };
export type PropinaElegida = { ok: true; propina: number } | { ok: false; motivo: "invalida" | "maxima" };

/** S8: the chosen tip in cents. Free amounts: empty = 0, must be a valid amount and at most 100 % of the monto. */
export function propinaDeEleccion(e: EleccionPropina, monto: number): PropinaElegida {
  if (e.tipo === "pct") return { ok: true, propina: propinaSugerida(monto, e.pct) };
  if (e.texto.trim() === "") return { ok: true, propina: 0 };
  const propina = parsearPesos(e.texto);
  if (propina === null) return { ok: false, motivo: "invalida" };
  if (propina > monto) return { ok: false, motivo: "maxima" };
  return { ok: true, propina };
}

export type VistaDivision =
  | { tipo: "sin" }
  | { tipo: "fija"; partes: number; faltan: number; libres: number; puedeCambiar: boolean };

/** S3: "dividida en 3", "faltan 2 de 3"; it can change only while no part is paid or in progress. */
export function estadoDeDivision(d: EstadoMesa["division"]): VistaDivision {
  if (d === null) return { tipo: "sin" };
  return {
    tipo: "fija",
    partes: d.partes,
    faltan: d.faltan,
    libres: Math.max(0, d.partes - d.pagadas - d.enCurso),
    puedeCambiar: d.pagadas === 0 && d.enCurso === 0,
  };
}

export type VistaEstado =
  | { tipo: "cargando" }
  | { tipo: "pagada"; falta: 0 }
  | { tipo: "sin_saldo"; falta: 0 }
  | { tipo: "en_curso"; falta: number }
  | { tipo: "pagable"; falta: number; disponible: number };

/** S12: how much is missing and whether the diner can pay now (nothing available = held by another payment). */
export function vistaDelEstado(e: EstadoMesa | null): VistaEstado {
  if (e === null) return { tipo: "cargando" };
  if (e.pagada) return { tipo: "pagada", falta: 0 };
  if (e.disponible > 0) return { tipo: "pagable", falta: e.saldo, disponible: e.disponible };
  if (e.saldo > 0 || e.enProceso > 0) return { tipo: "en_curso", falta: Math.max(0, e.saldo) };
  return { tipo: "sin_saldo", falta: 0 };
}

/** Shape of `pagosMesa:pago`. */
export type PagoMesa = {
  estado: string;
  monto: number;
  propina: number;
  total: number;
  checkoutUrl: string | null;
  falloPreferencia: boolean;
};

export type VistaPago =
  | { tipo: "cargando" }
  | { tipo: "preparando" }
  | { tipo: "redirigir"; url: string }
  | { tipo: "no_responde" }
  | { tipo: "procesando" }
  | { tipo: "aprobado" }
  | { tipo: "no_aprobado" };

/** What the diner sees of the payment he started, driven only by the reactive `pago` query. */
export function vistaDelPago(p: PagoMesa | null): VistaPago {
  if (p === null) return { tipo: "cargando" };
  switch (p.estado) {
    case "approved":
    case "partially_refunded":
    case "refunded":
      return { tipo: "aprobado" };
    case "rejected":
    case "expired":
    case "cancelled":
    case "annulled":
      return { tipo: "no_aprobado" };
    case "processing":
      return { tipo: "procesando" };
    default:
      if (p.falloPreferencia) return { tipo: "no_responde" };
      return p.checkoutUrl !== null ? { tipo: "redirigir", url: p.checkoutUrl } : { tipo: "preparando" };
  }
}

/** Minimal `Storage` so the in-flight payment survives the trip to Mercado Pago and back. */
export type AlmacenPago = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export const clavePagoEnCurso = (qrId: string): string => `cautivapp.pagoMesa.${qrId}`;

export function leerPagoEnCurso(a: AlmacenPago, qrId: string): string | null {
  try {
    return a.getItem(clavePagoEnCurso(qrId));
  } catch {
    return null;
  }
}

export function guardarPagoEnCurso(a: AlmacenPago, qrId: string, pagoId: string): void {
  try {
    a.setItem(clavePagoEnCurso(qrId), pagoId);
  } catch {
    /* storage unavailable: the table page still shows the state through `estado` */
  }
}

export function olvidarPagoEnCurso(a: AlmacenPago, qrId: string): void {
  try {
    a.removeItem(clavePagoEnCurso(qrId));
  } catch {
    /* nothing to forget */
  }
}

/** S15 (L13): the diner picks how to pay; "tarjeta" is a single option (no credit/debit split). */
export const MEDIOS = ["mercadopago", "efectivo", "tarjeta"] as const;
export type Medio = (typeof MEDIOS)[number];
export type MedioPedido = Exclude<Medio, "mercadopago">;

/** Shape of `pagosMesa:estado.pedidos` (only the diner's own requests, `propio: true`). */
export type PedidoDeEstado = { _id: string; medio: MedioPedido; monto: number; propina: number; total: number; propio?: true };
export type PedidoPropio = { pagoId: string; medio: MedioPedido; monto: number; propina: number; total: number };

/** S17: the diner's own request waiting for the waiter (it stays until someone cancels or the waiter confirms it). */
export function pedidoPropio(pedidos: readonly PedidoDeEstado[] | null | undefined): PedidoPropio | null {
  const p = (pedidos ?? []).find((x) => x.propio === true);
  return p ? { pagoId: p._id, medio: p.medio, monto: p.monto, propina: p.propina, total: p.total } : null;
}

/**
 * S17: what happened to a request we were showing once it is no longer pending. The saldo dropping means the
 * waiter confirmed ("cobrado"); otherwise it was cancelled (by the diner or the waiter). Nothing is released by time.
 */
export function resultadoDelPedido(
  visto: { pagoId: string; saldo: number },
  pedidos: readonly { pagoId: string }[],
  saldoAhora: number,
): "cobrado" | "cancelado" | null {
  if (pedidos.some((p) => p.pagoId === visto.pagoId)) return null;
  return saldoAhora < visto.saldo ? "cobrado" : "cancelado";
}

/** Shape of `pagosMesa:estado.pagosMp`: the diner's own open Mercado Pago payment (T10, S19). */
export type PagoMpAbierto = {
  _id: string;
  estado: "created" | "pending" | "processing" | string;
  monto: number;
  propina: number;
  total: number;
  checkoutUrl: string | null;
  falloPreferencia: boolean;
  /** A cancel was asked and Mercado Pago has not answered yet. */
  cancelando: boolean;
  /** Why the last cancel did not end cancelled (already charged, no answer). */
  rechazo: string | null;
};

export type VistaPagoMpPropio = {
  pagoId: string;
  total: number;
  monto: number;
  propina: number;
  /** "Seguir con el pago": the same checkout link, only while Mercado Pago can still take it. */
  seguirUrl: string | null;
  /** "Cancelar pago": not while it is being processed or a cancel is already on its way. */
  puedeCancelar: boolean;
  cancelando: boolean;
  procesando: boolean;
  /** The checkout is not ready (created) or no longer alive (expired by time, waiting for the release). */
  sinCheckout: "preparando" | "no_responde" | "vencido" | null;
  rechazo: string | null;
};

/**
 * S19: the diner's own open Mercado Pago payment, read from the server (not only from the device, so it survives a reload,
 * another browser and the return from Mercado Pago). While it is open Pagar is replaced by "Tenés un pago pendiente".
 * One open per access: the first one is the one. Null when there is none.
 */
export function pagoMpPropio(pagos: readonly PagoMpAbierto[] | null | undefined): VistaPagoMpPropio | null {
  const p = (pagos ?? [])[0];
  if (p === undefined) return null;
  const procesando = p.estado === "processing";
  return {
    pagoId: p._id,
    total: p.total,
    monto: p.monto,
    propina: p.propina,
    seguirUrl: p.estado === "pending" ? p.checkoutUrl : null,
    puedeCancelar: !procesando && !p.cancelando,
    cancelando: p.cancelando,
    procesando,
    sinCheckout:
      p.estado === "created" ? (p.falloPreferencia ? "no_responde" : "preparando") : p.estado === "pending" && p.checkoutUrl === null ? "vencido" : null,
    rechazo: p.rechazo,
  };
}
