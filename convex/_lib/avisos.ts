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

/** Channel preferences (avisos §2, RF2). No stored row means both channels on. */
export type Preferencias = { push: boolean; email: boolean };
export const DEFAULT_PREFERENCIAS: Preferencias = { push: true, email: true };

export async function findPrefsOf(ctx: Pick<QueryCtx, "db">, userId: Id<"users">) {
  return ctx.db
    .query("notificationPrefs")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .unique();
}

export async function preferenciasOf(ctx: Pick<QueryCtx, "db">, userId: Id<"users">): Promise<Preferencias> {
  const row = await findPrefsOf(ctx, userId);
  return row === null ? DEFAULT_PREFERENCIAS : { push: row.push, email: row.email };
}

export async function subscriptionsOf(ctx: Pick<QueryCtx, "db">, userId: Id<"users">) {
  return ctx.db
    .query("pushSubscriptions")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .collect();
}

/** §6: email only to a verified address. */
export async function verifiedEmailOf(ctx: Pick<QueryCtx, "db">, userId: Id<"users">) {
  const user = await ctx.db.get(userId);
  return user !== null && user.emailVerificado === true && user.email !== "" ? user.email : null;
}

/** RF2, R1: push when allowed and subscribed; otherwise email when allowed and verified. */
export async function elegirCanal(
  ctx: Pick<QueryCtx, "db">,
  userId: Id<"users">,
): Promise<"push" | "email" | null> {
  const prefs = await preferenciasOf(ctx, userId);
  if (prefs.push && (await subscriptionsOf(ctx, userId)).length > 0) return "push";
  if (prefs.email && (await verifiedEmailOf(ctx, userId)) !== null) return "email";
  return null;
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
    const canal = await elegirCanal(ctx, userId);
    if (canal === null) continue;
    const now = Date.now();
    const id = await ctx.db.insert("notificationDeliveries", {
      clave: aviso.clave,
      userId,
      canal,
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

const BASE64URL = /^[A-Za-z0-9_-]+={0,2}$/;
const MAX_LEN = 2048;

/**
 * avisos §6: "Suscripciones push válidas". A Web Push subscription is an https
 * endpoint plus the `p256dh` and `auth` keys in base64url.
 */
export function validSubscription(args: Pick<Doc<"pushSubscriptions">, "endpoint" | "p256dh" | "auth">) {
  let url: URL | undefined;
  try {
    url = new URL(args.endpoint);
  } catch {
    url = undefined;
  }
  const keyOk = (k: string) => k.length > 0 && k.length <= MAX_LEN && BASE64URL.test(k);
  if (
    url === undefined ||
    url.protocol !== "https:" ||
    args.endpoint.length > MAX_LEN ||
    !keyOk(args.p256dh) ||
    !keyOk(args.auth)
  ) {
    throw accessError("INVALID_INPUT");
  }
  return { endpoint: args.endpoint, p256dh: args.p256dh, auth: args.auth };
}
