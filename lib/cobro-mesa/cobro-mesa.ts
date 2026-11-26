import type { Motivo } from "@/convex/_lib/llamados";
import { motivoTexto } from "@/lib/llamados/llamados";
import { parsearPesos } from "@/lib/carta/dinero";
import { estadoDeDivision, propinaDeEleccion, type EleccionPropina, type EstadoMesa, type Forma } from "@/lib/pago-mesa/pago-mesa";

/**
 * pago-en-mesa T5: pure view logic of the waiter's table payment (S10 S11 S12). The client only picks
 * forma / parts / amount and the tip; the server computes the real amount (R1), so the amounts here
 * are only for showing and for catching obvious mistakes before the call.
 */

/** Shape of `pagosMesa:estadoDeMesa` (S12). */
export type EstadoCobro = EstadoMesa;

export type ResumenMesa = {
  falta: number;
  reservado: number;
  enProceso: number;
  pagada: boolean;
  /** Something is held or in process: closing is blocked by the server meanwhile. */
  hayPagoEnCurso: boolean;
  /** There is saldo disponible (saldo minus holds) to collect by hand. */
  puedeCobrar: boolean;
  division: ReturnType<typeof divisionVisible>;
};

function divisionVisible(d: EstadoCobro["division"]) {
  const v = estadoDeDivision(d);
  return v.tipo === "sin" ? null : { partes: v.partes, faltan: v.faltan, libres: v.libres, puedeCambiar: v.puedeCambiar };
}

/** S12: what the waiter sees of the table payment; null while it loads or without an open session. */
export function resumenDeMesa(e: EstadoCobro | null): ResumenMesa | null {
  if (e === null) return null;
  return {
    falta: Math.max(0, e.saldo),
    reservado: e.reservado,
    enProceso: e.enProceso,
    pagada: e.pagada,
    hayPagoEnCurso: e.reservado > 0 || e.enProceso > 0,
    puedeCobrar: e.disponible > 0,
    division: divisionVisible(e.division),
  };
}

/** S12 (L2): a paid table stays open; the waiter closes it with one tap, with `tables.close`. */
export const puedeCerrarPagada = (r: ResumenMesa | null, permisos: readonly string[]): boolean =>
  r !== null && r.pagada && permisos.includes("tables.close");

export type MotivoCobroInvalido = "sin_saldo" | "monto" | "supera" | "sin_division" | "sin_partes" | "propina_invalida" | "propina_maxima";

export type CobroArmado =
  | { ok: true; args: { forma: Forma; monto?: number; propina: number }; monto: number }
  | { ok: false; motivo: MotivoCobroInvalido };

/** One part as the server computes it: `allocate(disponible, partes libres)[0]` (the remainder cents go first). */
const primeraParte = (disponible: number, libres: number): number => Math.floor(disponible / libres) + (disponible % libres > 0 ? 1 : 0);

/** S10 S8: the arguments of `pagosMesa:cobrarManual` (without medio and clave) and the monto they should charge. */
export function armarCobro(i: {
  forma: Forma;
  textoMonto: string;
  propina: EleccionPropina;
  disponible: number;
  division: EstadoCobro["division"];
}): CobroArmado {
  if (i.disponible <= 0) return { ok: false, motivo: "sin_saldo" };
  let monto = i.disponible;
  if (i.forma === "monto") {
    const m = parsearPesos(i.textoMonto);
    if (m === null || m <= 0) return { ok: false, motivo: "monto" };
    if (m > i.disponible) return { ok: false, motivo: "supera" };
    monto = m;
  } else if (i.forma === "partes") {
    if (i.division === null) return { ok: false, motivo: "sin_division" };
    const libres = i.division.partes - i.division.pagadas - i.division.enCurso;
    if (libres <= 0) return { ok: false, motivo: "sin_partes" };
    monto = primeraParte(i.disponible, libres);
  }
  const p = propinaDeEleccion(i.propina, monto);
  if (!p.ok) return { ok: false, motivo: p.motivo === "invalida" ? "propina_invalida" : "propina_maxima" };
  return { ok: true, args: { forma: i.forma, ...(i.forma === "monto" ? { monto } : {}), propina: p.propina }, monto };
}

/** S11: same bound as the server (`MOTIVO_ANULACION_MAX`). */
export const MOTIVO_ANULACION_MAX = 500;

/** S11: the motivo is mandatory; trimmed, at most 500 characters. Null if it is not valid. */
export function motivoDeAnulacion(texto: string): string | null {
  const t = texto.trim();
  return t === "" || t.length > MOTIVO_ANULACION_MAX ? null : t;
}

/** S11 (L2): only encargado / dueño (`payments.void`); the mozo never sees "Anular". */
export const puedeAnularCobros = (permisos: readonly string[]): boolean => permisos.includes("payments.void");

/** S11: a cobro already annulled (or not approved) has no "Anular". */
export const puedeAnularPago = (p: { estado: string }, permisos: readonly string[]): boolean =>
  puedeAnularCobros(permisos) && p.estado === "approved";

/** S3: participants of an equal-parts split, 2-30 (as the server). Null if not valid. */
export function partesDeTexto(texto: string): number | null {
  const t = texto.trim();
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return n >= 2 && n <= 30 ? n : null;
}

/** S15 S17: a diner's payment request (`pagosMesa:estadoDeMesa` → `pedidos`). */
export type PedidoDePago = { _id: string; medio: string; monto: number; propina: number; total: number; creadoEn: number };

type FilaCobro = { _id: string; medio: string; estado: string; monto: number; propina: number; creadoEn: number };

const MEDIOS_DE_PEDIDO = ["efectivo", "tarjeta"];

/**
 * S15 S17: the requests waiting for the waiter, oldest first. They come from `estadoDeMesa.pedidos` and
 * from the `pending` rows of `cobrosDeMesa` (either may arrive first); the same id shows once.
 */
export function pedidosDePago(pedidos: readonly PedidoDePago[] | null | undefined, cobros: readonly FilaCobro[] | null | undefined): PedidoDePago[] {
  const porId = new Map<string, PedidoDePago>();
  for (const c of cobros ?? []) {
    if (c.estado !== "pending" || !MEDIOS_DE_PEDIDO.includes(c.medio)) continue;
    porId.set(c._id, { _id: c._id, medio: c.medio, monto: c.monto, propina: c.propina, total: c.monto + c.propina, creadoEn: c.creadoEn });
  }
  for (const p of pedidos ?? []) porId.set(p._id, { _id: p._id, medio: p.medio, monto: p.monto, propina: p.propina, total: p.total, creadoEn: p.creadoEn });
  return [...porId.values()].sort((a, b) => a.creadoEn - b.creadoEn);
}

/** S19 (T10): an open Mercado Pago payment of the table (`pagosMesa:estadoDeMesa` → `pagosMp`), who / when / amount. */
export type PagoMpDeMesa = {
  _id: string;
  estado: string;
  monto: number;
  propina: number;
  total: number;
  creadoEn: number;
  cancelando: boolean;
  rechazo: string | null;
  comensal?: number;
};

/** S19: the open Mercado Pago payments of the table, oldest first; null or loading is an empty list. */
export const pagosMpDeMesa = (pagos: readonly PagoMpDeMesa[] | null | undefined): PagoMpDeMesa[] => [...(pagos ?? [])].sort((a, b) => a.creadoEn - b.creadoEn);

/**
 * S19 (L16): "Cancelar" of a pending Mercado Pago payment needs `payments.register`, like the manual cobro; not while it is
 * being processed or a cancel is already on its way. There is no "Cobrado" for Mercado Pago: it is approved only by the processor.
 */
export const puedeCancelarPagoMp = (p: Pick<PagoMpDeMesa, "estado" | "cancelando">, permisos: readonly string[]): boolean =>
  permisos.includes("payments.register") && p.estado !== "processing" && !p.cancelando;

/** S15 S17: "Cobrado" and "Cancelar" need `payments.register`, like the manual cobro. */
export const puedeResolverPedido = (permisos: readonly string[]): boolean => permisos.includes("payments.register");

/** S17: how a row of the manual payments list looks; a pending request is not an approved cobro. */
export function vistaDeCobro(estado: string): "pendiente" | "cobrado" | "anulado" {
  return estado === "pending" ? "pendiente" : estado === "annulled" ? "anulado" : "cobrado";
}

/** S16: a llamado of a payment request carries the `pagoId` of the request (`salon:mesas` → `llamadosMotivos`). */
export const esLlamadoDePago = (l: { pagoId?: string }): boolean => l.pagoId !== undefined;

/** S16: the llamado line in Mis mesas; a payment llamado shows its own texto, not "Otro: …". */
export function textoDeLlamado(l: { motivo: Motivo; texto: string | null; pagoId?: string }): string {
  return esLlamadoDePago(l) && l.texto ? l.texto : motivoTexto(l.motivo, l.texto);
}

/** S16: shortcut from a llamado to the table's Cuenta tab. */
export const rutaDeCuenta = (mesaId: string): string => `/mozo/mesa/${mesaId}?pestana=cuenta`;

/** S16: the tab the table screen opens on (`?pestana=cuenta`); anything else opens "cargar". */
export const pestanaInicial = (search: string): "cargar" | "cuenta" => (new URLSearchParams(search).get("pestana") === "cuenta" ? "cuenta" : "cargar");
