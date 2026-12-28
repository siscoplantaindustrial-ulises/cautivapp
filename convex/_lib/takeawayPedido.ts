import type { DatabaseReader } from "../_generated/server";
import { accessError } from "./errors";
import { pagadoOnline } from "./pagosOrden";
import type { EstadoPedido } from "./pedidos";
import { proximoCierre } from "./tiempo";

/**
 * Take away order rules (docs/features/take-away.md S3, S6, S12): customer data, the
 * tracking token and the limit of unpaid orders per phone.
 */

export const NOMBRE_MIN = 2;
export const NOMBRE_MAX = 60;
/** R6: open unpaid orders per phone at a time (por defecto 2). */
export const LIMITE_SIN_PAGAR = 2;

export const MENSAJES_PEDIDO_TAKE_AWAY = {
  nombre: `Ingresá un nombre de ${NOMBRE_MIN} a ${NOMBRE_MAX} caracteres.`,
  telefono: "Ingresá un teléfono argentino válido, con código de área.",
  redSocial: `Ingresá un usuario de Instagram o Facebook sin espacios, de hasta 100 caracteres.`,
  limite: `Ya hay ${LIMITE_SIN_PAGAR} pedidos sin pagar abiertos con este teléfono. Retiralos o esperá a que se cierren para pedir otro.`,
  yaCancelado: "Este pedido ya está cancelado.",
  noCancelable: "El bar ya aceptó tu pedido. Para cancelarlo, comunicate con el bar.",
  canceladoPorCliente: "Cancelado por el cliente",
} as const;

const TOKEN = /^[0-9a-f]{32}$/;

/** R4: the take away order of a tracking token, or null (malformed or unknown token). */
export async function pedidoPorToken(ctx: { db: DatabaseReader }, token: string) {
  if (!TOKEN.test(token)) return null;
  const order = await ctx.db
    .query("orders")
    .withIndex("by_takeaway_token", (q) => q.eq("takeAway.token", token))
    .unique();
  return order !== null && order.canal === "takeaway" ? order : null;
}

/** States in which a take away order waits in the queue (seguimiento: "pedidos antes"). */
export const EN_COLA: readonly EstadoPedido[] = ["pendiente", "aceptado", "en_preparacion"];

/** §6: the name trimmed with collapsed spaces, or null when it is not 2–60 characters. */
export function normalizarNombre(nombre: string): string | null {
  const limpio = nombre.trim().replace(/\s+/g, " ");
  const largo = [...limpio].length;
  return largo >= NOMBRE_MIN && largo <= NOMBRE_MAX ? limpio : null;
}

/**
 * §6: an Argentine number with area code as "+54" + 10 digits, or null. Accepts the usual
 * spellings: "+54 9", a leading "0" on the area code and the mobile "15" after it, with
 * spaces, dashes, dots or parentheses. Mobile and landline spellings of the same number
 * normalize to the same key, so R6 counts them together.
 */
export function normalizarTelefono(telefono: string): string | null {
  if (!/^[\d\s()+.-]+$/.test(telefono)) return null;
  let d = telefono.replace(/\D/g, "");
  if (d.startsWith("54") && d.length >= 12) {
    d = d.slice(2);
    if (d.startsWith("9")) d = d.slice(1);
  }
  if (d.startsWith("0")) d = d.slice(1);
  if (d.length === 12) {
    // Area codes have 2 to 4 digits; the mobile "15" follows the area code.
    const k = [2, 3, 4].find((n) => d.slice(n, n + 2) === "15");
    if (k !== undefined) d = d.slice(0, k) + d.slice(k + 2);
  }
  // Area codes start with 1, 2 or 3; 0800 and similar are not personal numbers.
  return /^[1-3]\d{9}$/.test(d) ? `+54${d}` : null;
}

export const RED_SOCIAL_MAX = 100;

/**
 * The optional Instagram or Facebook user (or profile link), trimmed. Empty → `undefined`
 * (not given); longer than 100 characters or with spaces inside → `null` (invalid).
 */
export function normalizarRedSocial(redSocial: string | undefined): string | null | undefined {
  const limpio = redSocial?.trim() ?? "";
  if (limpio === "") return undefined;
  return [...limpio].length <= RED_SOCIAL_MAX && !/\s/.test(limpio) ? limpio : null;
}

/** How long an identical order from the same phone counts as a double tap (C2). */
const REPETIDO_MS = 30_000;

/** Order of a line, ignoring ids: the same cart always yields the same signature. */
function firmaDeItems(items: ReadonlyArray<{ productId?: unknown; variantes: ReadonlyArray<{ opcionId: unknown }>; cantidad: number; notas?: string; media?: boolean }>): string {
  return items
    .map((i) => JSON.stringify([i.productId, i.variantes.map((x) => x.opcionId), i.cantidad, i.notas ?? null, i.media === true]))
    .sort()
    .join("|");
}

/**
 * C2: the order this same phone just confirmed with the same cart and pickup (a double tap
 * or a retry), or null. Only a recent, still-pending order counts, so reordering later works.
 */
export async function pedidoRepetido(
  ctx: { db: DatabaseReader },
  now: number,
  nuevo: { telefono: string | undefined; pago: "al_retirar" | "online"; loAntesPosible: boolean; retiroEn: number; items: Parameters<typeof firmaDeItems>[0] },
) {
  // Without a phone there is nothing to match the order on.
  if (nuevo.telefono === undefined) return null;
  const telefono = nuevo.telefono;
  const firma = firmaDeItems(nuevo.items);
  const orders = await ctx.db
    .query("orders")
    .withIndex("by_takeaway_telefono", (q) => q.eq("takeAway.telefono", telefono))
    .collect();
  for (const o of orders) {
    const t = o.takeAway;
    if (t === undefined || o.estado !== "pendiente" || now - o._creationTime > REPETIDO_MS) continue;
    if (t.pago !== nuevo.pago || t.loAntesPosible !== nuevo.loAntesPosible) continue;
    if (!nuevo.loAntesPosible && t.retiroEn !== nuevo.retiroEn) continue;
    const items = await ctx.db.query("orderItems").withIndex("by_order", (q) => q.eq("orderId", o._id)).collect();
    if (firmaDeItems(items) === firma) return o;
  }
  return null;
}

/** R4: an unguessable tracking token (128 random bits, hex). */
export function nuevoToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** States of an order still open (not delivered nor cancelled). */
export const ABIERTOS: readonly EstadoPedido[] = ["pendiente", "aceptado", "en_preparacion", "listo"];

/** R6, S14: open take away orders with this phone still unpaid; one whose online payment was approved does not count. */
export async function sinPagarAbiertos(ctx: { db: DatabaseReader }, telefono: string): Promise<number> {
  const orders = await ctx.db
    .query("orders")
    .withIndex("by_takeaway_telefono", (q) => q.eq("takeAway.telefono", telefono))
    .collect();
  return orders.filter((o) => ABIERTOS.includes(o.estado) && !pagadoOnline(o)).length;
}

const MOTIVO_MSG = "Indicá el motivo.";
const MOTIVO_MAX = 500;

/** Same rule as `orders:cancelar` (R5): trimmed, mandatory, at most 500 characters. */
export function motivoValido(motivo: string): string {
  const limpio = motivo.trim();
  if (limpio === "") throw accessError("INVALID_INPUT", MOTIVO_MSG);
  if (limpio.length > MOTIVO_MAX) throw accessError("INVALID_INPUT");
  return limpio;
}

/** The latest `cierreDia` instant at or before `nowMs` in the bar zone: when the bar day ended. */
export function cierreAnterior(nowMs: number, zonaHoraria: string, cierreDia: string): number {
  let cierre = proximoCierre(nowMs - 2 * 86_400_000, zonaHoraria, cierreDia);
  for (let next = proximoCierre(cierre, zonaHoraria, cierreDia); next <= nowMs; next = proximoCierre(cierre, zonaHoraria, cierreDia)) {
    cierre = next;
  }
  return cierre;
}
