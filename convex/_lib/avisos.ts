import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { accessError } from "./errors";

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
