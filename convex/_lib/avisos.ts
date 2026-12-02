import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { accessError } from "./errors";

/**
 * One event to notify (avisos §2). `clave` identifies the event, e.g.
 * `pedido.nuevo:<orderId>`: the same clave never reaches a recipient twice (R2).
 * R5: titulo/cuerpo never carry amounts or other diners' data; callers build them.
 */
export type Aviso = { clave: string; titulo: string; cuerpo: string; url?: string };

/** §8: the first attempt plus up to 3 retries. */
export const MAX_INTENTOS = 4;
/** Delay before retry n (1-based): 30 s, 2 min, 8 min. */
export const backoffMs = (intentos: number) => 30_000 * 4 ** (intentos - 1);

/** Push preference (avisos §2, RF2). No stored row means push on. */
export type Preferencias = { push: boolean };
export const DEFAULT_PREFERENCIAS: Preferencias = { push: true };

export async function findPrefsOf(ctx: Pick<QueryCtx, "db">, userId: Id<"users">) {
  return ctx.db
    .query("notificationPrefs")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .unique();
}

export async function preferenciasOf(ctx: Pick<QueryCtx, "db">, userId: Id<"users">): Promise<Preferencias> {
  const row = await findPrefsOf(ctx, userId);
  return row === null ? DEFAULT_PREFERENCIAS : { push: row.push };
}

export async function subscriptionsOf(ctx: Pick<QueryCtx, "db">, userId: Id<"users">) {
  return ctx.db
    .query("pushSubscriptions")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .collect();
}

/** RF2: an aviso exists only when push is on and the user has at least one subscription. */
export async function elegirCanal(ctx: Pick<QueryCtx, "db">, userId: Id<"users">): Promise<boolean> {
  const prefs = await preferenciasOf(ctx, userId);
  return prefs.push && (await subscriptionsOf(ctx, userId)).length > 0;
}

/**
 * Enqueue one aviso per recipient inside the originating mutation and schedule its
 * send (R3): nothing is sent here, so a send failure never reverts the business
 * operation (R4). Returns how many avisos were enqueued.
 */
export async function encolarAviso(ctx: MutationCtx, aviso: Aviso, destinatarios: Id<"users">[]) {
  let enqueued = 0;
  for (const userId of new Set(destinatarios)) {
    const existing = await ctx.db
      .query("notificationDeliveries")
      .withIndex("by_clave_user", (q) => q.eq("clave", aviso.clave).eq("userId", userId))
      .first();
    if (existing !== null) continue;
    if (!(await elegirCanal(ctx, userId))) continue;
    const now = Date.now();
    const id = await ctx.db.insert("notificationDeliveries", {
      clave: aviso.clave,
      userId,
      titulo: aviso.titulo,
      cuerpo: aviso.cuerpo,
      url: aviso.url,
      estado: "pendiente",
      intentos: 0,
      creadoEn: now,
      actualizadoEn: now,
    });
    await ctx.scheduler.runAfter(0, internal.avisosEnvio.enviar, { recordId: id });
    enqueued++;
  }
  return enqueued;
}

/**
 * reservas S9: an aviso for the diner devices of one reservation (no account). Same queue, retries and
 * dedup as `encolarAviso`, keyed by (clave, reservaId). Nothing is enqueued without a device.
 * Returns whether it was enqueued.
 */
export async function encolarAvisoReserva(ctx: MutationCtx, aviso: Aviso, reservaId: Id<"reservations">) {
  const existing = await ctx.db
    .query("notificationDeliveries")
    .withIndex("by_clave_reserva", (q) => q.eq("clave", aviso.clave).eq("reservaId", reservaId))
    .first();
  if (existing !== null) return false;
  const devices = await ctx.db
    .query("reservationPushSubscriptions")
    .withIndex("by_reserva", (q) => q.eq("reservaId", reservaId))
    .first();
  if (devices === null) return false;
  const now = Date.now();
  const id = await ctx.db.insert("notificationDeliveries", {
    clave: aviso.clave,
    reservaId,
    titulo: aviso.titulo,
    cuerpo: aviso.cuerpo,
    url: aviso.url,
    estado: "pendiente",
    intentos: 0,
    creadoEn: now,
    actualizadoEn: now,
  });
  await ctx.scheduler.runAfter(0, internal.avisosEnvio.enviar, { recordId: id });
  return true;
}

const PUSH_HOSTS = ["fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com"];
const PUSH_SUFFIXES = [".notify.windows.com", ".push.apple.com"];

/**
 * C3, T5f: whether `endpoint` is https on a real Web Push service (FCM, Mozilla autopush, WNS, Apple), never an
 * arbitrary or internal host: the server posts to this URL to deliver the aviso.
 */
export function endpointPushPermitido(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  const host = url.hostname.toLowerCase();
  const hostOk = PUSH_HOSTS.includes(host) || PUSH_SUFFIXES.some((s) => host.endsWith(s) && host.length > s.length);
  return url.protocol === "https:" && hostOk && url.username === "" && url.password === "" && (url.port === "" || url.port === "443");
}

const BASE64URL = /^[A-Za-z0-9_-]+={0,2}$/;
const MAX_LEN = 2048;

/**
 * avisos §6: "Suscripciones push válidas". A Web Push subscription is an https
 * endpoint on an allowed push service plus the `p256dh` and `auth` keys in base64url.
 */
export function validSubscription(args: Pick<Doc<"pushSubscriptions">, "endpoint" | "p256dh" | "auth">) {
  const keyOk = (k: string) => k.length > 0 && k.length <= MAX_LEN && BASE64URL.test(k);
  if (
    !endpointPushPermitido(args.endpoint) ||
    args.endpoint.length > MAX_LEN ||
    !keyOk(args.p256dh) ||
    !keyOk(args.auth)
  ) {
    throw accessError("INVALID_INPUT");
  }
  return { endpoint: args.endpoint, p256dh: args.p256dh, auth: args.auth };
}
