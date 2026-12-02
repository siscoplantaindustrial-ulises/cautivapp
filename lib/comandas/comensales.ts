import { COMENSALES_MAX } from "@/convex/_lib/mesas";

/**
 * pago-por-items S12: the waiter changes the comensales of an open table with a stepper. The server
 * has the last word (it rejects below the fixed parts or the loaded names); this only keeps the
 * number a whole count from 1 to the table maximum.
 */

export const COMENSALES_MIN = 1;
export { COMENSALES_MAX };

/** The count after tapping "uno más" (+1) or "uno menos" (-1), kept between 1 and 50. */
export const ajustarComensales = (actual: number, delta: number): number =>
  Math.min(COMENSALES_MAX, Math.max(COMENSALES_MIN, Math.trunc(actual) + delta));
