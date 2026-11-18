/*
 * Assets-only service worker (ADR-005): no offline mode. It also shows avisos push
 * (docs/features/avisos.md) and opens their link on click.
 *
 * Hashed build assets are cache-first (they never change). Icons and the
 * manifest are not hashed, so they are stale-while-revalidate: a brand change
 * reaches devices on the next visit. Pages and data always go to the network.
 * Bump CACHE when this strategy changes.
 */
const CACHE = "assets-v2";
const HASHED = /^\/_next\/static\//;
const UNHASHED = [/^\/icon(\/|$)/, /^\/apple-icon/, /^\/manifest\.webmanifest$/];

self.addEventListener("install", () => self.skipWaiting());

/* avisos S2: payload { titulo, cuerpo, url } from convex/avisosEnvio.ts. */
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = (event.data && event.data.json()) || {};
  } catch {
    data = {};
  }
  event.waitUntil(
    self.registration.showNotification(data.titulo || "Aviso", {
      body: data.cuerpo || "",
      icon: "/icon",
      badge: "/icon",
      data: { url: data.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (windows) => {
      const open = windows.find((w) => w.url.startsWith(self.location.origin));
      if (!open) return self.clients.openWindow(url);
      await open.navigate(url);
      return open.focus();
    }),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const hashed = HASHED.test(url.pathname);
  if (!hashed && !UNHASHED.some((re) => re.test(url.pathname))) return;

  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const refresh = () =>
        fetch(request).then((response) => {
          if (response.ok) cache.put(request, response.clone());
          return response;
        });
      const cached = await cache.match(request);
      if (!cached) return refresh();
      if (!hashed) event.waitUntil(refresh().catch(() => undefined));
      return cached;
    }),
  );
});
