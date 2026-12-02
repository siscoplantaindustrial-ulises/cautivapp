import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";

/**
 * pago-en-mesa (ADR-010): what a table session has received or has on its way at SESSION level,
 * read from the real `payments` (rows with `sessionId`) and `balanceHolds` tables. Low level: it
 * knows nothing of the bill (`cuenta.ts` uses it), so it can be imported from anywhere.
 */

/** States in which the money was received (a refund keeps the payment as collected). */
const COBRADOS: readonly Doc<"payments">["estado"][] = ["approved", "partially_refunded", "refunded"];
/** Online attempts not settled yet: the money is on its way. */
const EN_PROCESO: readonly Doc<"payments">["estado"][] = ["pending", "processing"];

/** R4: the active holds of a session (the index also serves the concurrency check). */
export function reservasActivas(db: DatabaseReader, sessionId: Id<"tableSessions">) {
  return db
    .query("balanceHolds")
    .withIndex("by_session_estado", (q) => q.eq("sessionId", sessionId).eq("estado", "activa"))
    .collect();
}

/** The payments of the whole session (not the per-order ones, which carry no `sessionId`). */
export function pagosDeSesion(db: DatabaseReader, sessionId: Id<"tableSessions">) {
  return db
    .query("payments")
    .withIndex("by_session", (q) => q.eq("sessionId", sessionId))
    .collect();
}

export async function tienePagosDeSesion(db: DatabaseReader, sessionId: Id<"tableSessions">): Promise<boolean> {
  return (await db.query("payments").withIndex("by_session", (q) => q.eq("sessionId", sessionId)).first()) !== null;
}

export type MovimientosSesion = {
  /** Session payments received, and what was refunded of them. */
  cobrado: number;
  devuelto: number;
  /** Active holds. */
  reservado: number;
  /**
   * `reservado` plus the session payments still `pending`/`processing` that no active hold
   * covers (a payment under an active hold is that hold's money: counted once).
   */
  enProceso: number;
  /** Anything in flight: an active hold or a session payment in process. */
  hayEnCurso: boolean;
};

export async function movimientosDeSesion(db: DatabaseReader, sessionId: Id<"tableSessions">): Promise<MovimientosSesion> {
  const holds = await reservasActivas(db, sessionId);
  const activas = new Set(holds.map((h) => h._id));
  const reservado = holds.reduce((a, h) => a + h.monto, 0);
  let cobrado = 0;
  let devuelto = 0;
  let sueltos = 0;
  let sueltosN = 0;
  for (const p of await pagosDeSesion(db, sessionId)) {
    if (COBRADOS.includes(p.estado)) {
      cobrado += p.monto;
      const refunds = await db.query("refunds").withIndex("by_payment", (q) => q.eq("paymentId", p._id)).collect();
      for (const r of refunds) if (r.estado !== "rejected") devuelto += r.monto;
    } else if (EN_PROCESO.includes(p.estado) && !(p.balanceHoldId !== undefined && activas.has(p.balanceHoldId))) {
      sueltos += p.monto;
      sueltosN++;
    }
  }
  return { cobrado, devuelto, reservado, enProceso: reservado + sueltos, hayEnCurso: holds.length > 0 || sueltosN > 0 };
}

/**
 * Pours `pool` cents over the orders in order (oldest first): each gets at most what it still
 * owes (`restantes`, never negative). Returns what each one received and what is left over.
 * The coverage of a mesa order by session payments is exactly this: derived, never stored.
 */
export function cubrirEnOrden(pool: number, restantes: readonly number[]): { cubierto: number[]; sobrante: number } {
  let resto = Math.max(0, pool);
  const cubierto = restantes.map((r) => {
    const x = Math.min(resto, Math.max(0, r));
    resto -= x;
    return x;
  });
  return { cubierto, sobrante: resto };
}

/**
 * pago-por-items (ADR-011): item-level coverage. An item is split in `UNIDAD` units, the least common multiple of
 * 1..30: any fraction 1/2..1/10 and any share 1/m of an item among up to 30 people is a whole number of units, so
 * R1 (reserved + paid never above 1) is an exact integer sum, whatever the mix of denominators.
 */
export const UNIDAD = (() => {
  let l = 1;
  for (let i = 2; i <= 30; i++) l = (l / mcd(l, i)) * i;
  return l;
})();

export function mcd(a: number, b: number): number {
  while (b !== 0) [a, b] = [b, a % b];
  return a;
}

/** Units as a reduced fraction of the item (0 → 0/1). */
export function fraccionDeUnidades(unidades: number): { numerador: number; denominador: number } {
  if (unidades <= 0) return { numerador: 0, denominador: 1 };
  const g = mcd(unidades, UNIDAD);
  return { numerador: unidades / g, denominador: UNIDAD / g };
}

/**
 * The item coverage that counts: `reservada` rows (their hold is active) and `pagada` rows, except those of a payment
 * that was fully refunded (the money went back: the item is unpaid again). Low level, like the rest of this file.
 */
export async function coberturasActivas(db: DatabaseReader, sessionId: Id<"tableSessions">): Promise<Doc<"itemCoverage">[]> {
  const filas: Doc<"itemCoverage">[] = [];
  for (const estado of ["reservada", "pagada"] as const) {
    const rows = await db.query("itemCoverage").withIndex("by_session_estado", (q) => q.eq("sessionId", sessionId).eq("estado", estado)).collect();
    for (const r of rows) {
      if (estado === "pagada" && r.paymentId !== undefined && (await db.get(r.paymentId))?.estado === "refunded") continue;
      filas.push(r);
    }
  }
  return filas;
}
