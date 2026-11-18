/** Browser side of avisos push (S2, S6). Pure helpers, no DOM access. */

/** The VAPID public key (base64url) as `applicationServerKey` bytes. */
export function claveServidor(base64url: string): Uint8Array {
  const base64 = base64url.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(base64url.length / 4) * 4, "=");
  const raw = atob(base64);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

type SuscripcionJson = { endpoint?: string; keys?: Record<string, string | undefined> };

/** What `avisos:suscribirPush` needs, from `PushSubscription.toJSON()`; null when incomplete. */
export function datosSuscripcion(json: SuscripcionJson) {
  const { endpoint, keys } = json;
  if (!endpoint || !keys?.p256dh || !keys.auth) return null;
  return { endpoint, p256dh: keys.p256dh, auth: keys.auth };
}

export type Soporte = "disponible" | "sin-soporte" | "sin-configurar" | "bloqueado";

/**
 * Whether this device can receive push. An iPhone only has push once the app is added
 * to the home screen, so outside it this reads `sin-soporte`.
 */
export function estadoSoporte(env: {
  serviceWorker: boolean;
  pushManager: boolean;
  notification: boolean;
  clave: string | undefined;
  permiso: NotificationPermission | undefined;
}): Soporte {
  if (!env.serviceWorker || !env.pushManager || !env.notification) return "sin-soporte";
  if (!env.clave) return "sin-configurar";
  if (env.permiso === "denied") return "bloqueado";
  return "disponible";
}
