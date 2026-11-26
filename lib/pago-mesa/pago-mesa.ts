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
};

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
