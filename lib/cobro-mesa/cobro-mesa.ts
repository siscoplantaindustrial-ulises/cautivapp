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
