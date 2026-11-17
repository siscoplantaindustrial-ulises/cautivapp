/*
 * Assets-only service worker (ADR-005): no offline mode.
 * Hashed build assets are cache-first (they never change). Icons and the
 * manifest are not hashed, so they are stale-while-revalidate: a brand change
 * reaches devices on the next visit. Pages and data always go to the network.
 * Bump CACHE when this strategy changes.
 */
const CACHE = "assets-v2";
const HASHED = /^\/_next\/static\//;
const UNHASHED = [/^\/icon(\/|$)/, /^\/apple-icon/, /^\/manifest\.webmanifest$/];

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
