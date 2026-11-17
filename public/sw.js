/*
 * Assets-only service worker (ADR-005): no offline mode.
 * Caches hashed build assets, icons and the manifest. Pages and data always go
 * to the network. Bump CACHE when this strategy changes.
 */
const CACHE = "assets-v1";
const CACHEABLE = [/^\/_next\/static\//, /^\/icon(\/|$)/, /^\/apple-icon/, /^\/manifest\.webmanifest$/];

self.addEventListener("install", () => self.skipWaiting());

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
  if (url.origin !== self.location.origin || !CACHEABLE.some((re) => re.test(url.pathname))) return;

  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok) cache.put(request, response.clone());
      return response;
    }),
  );
});
