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
