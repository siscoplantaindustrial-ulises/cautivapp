/*
 * Service worker: build assets (ADR-005), the waiter's screens without connection (ADR-015,
 * docs/features/modo-offline.md) and avisos push (docs/features/avisos.md), opening their link on click.
 *
 * Hashed build assets are cache-first (they never change). Icons and the
 * manifest are not hashed, so they are stale-while-revalidate: a brand change
 * reaches devices on the next visit. Pages go to the network; only `/mozo` has a copy, used when the
 * network fails or takes too long. That page carries no data: it is the same for everybody.
 * Bump CACHE when this strategy changes.
 */
const CACHE = "assets-v3";
/* The waiter's page: "Mis mesas" and every "Mesa" are the same document, the address picks the view. */
const MOZO = "/mozo";
const ES_MOZO = /^\/mozo(\/mesa\/[^/]+)?\/?$/;
/* Where a waiter lands when opening the installed app; without network they go to their screen. */
const ENTRADAS = ["/", "/continuar"];
const ESPERA_MS = 4000;
/* Clerk's browser script: another origin, its address has the version. Same rule as lib/sin-conexion/sw.ts. */
const CLERK = /^https:\/\/[^/]+\/npm\/@clerk\/[^?]+\.js(\?|$)/;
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

/** Stores the waiter's page only once all its files are stored: a copy that can not start is worse than an old one. */
async function guardarMozo(response, extras = []) {
  const cache = await caches.open(CACHE);
  const html = await response.clone().text();
  const propios = html.match(/\/_next\/static\/[^"'\\\s)<>]+/g) || [];
  const faltan = [];
  for (const url of new Set([...propios, ...extras])) if (!(await cache.match(url))) faltan.push(url);
  await Promise.all(
    faltan.map(async (url) => {
      const r = await fetch(url, CLERK.test(url) ? { mode: "cors", credentials: "omit" } : undefined);
      // Clerk's script is a bonus: the page opens without it.
      if (r.ok) await cache.put(url, r);
      else if (!CLERK.test(url)) throw new Error(url);
    }),
  );
  await cache.put(MOZO, response);
}

const esPagina = (r) => r.ok && r.type === "basic" && !r.redirected && (r.headers.get("content-type") || "").includes("text/html");

/* The waiter's screen asks for it while there is connection (components/sin-conexion/precarga.tsx). */
self.addEventListener("message", (event) => {
  if (!event.data || event.data.tipo !== "preparar-mozo") return;
  const extras = (event.data.archivos || []).filter((u) => typeof u === "string" && (CLERK.test(u) || HASHED.test(new URL(u, self.location.origin).pathname)));
  event.waitUntil(
    fetch(MOZO)
      .then((r) => (esPagina(r) ? guardarMozo(r, extras) : undefined))
      .catch(() => undefined),
  );
});

/** Network first; the copy when it fails or takes too long (a wifi that is there but answers nothing). */
async function abrirMozo(event) {
  const copia = await (await caches.open(CACHE)).match(MOZO);
  const red = fetch(event.request).then((r) => {
    if (esPagina(r)) event.waitUntil(guardarMozo(r.clone()).catch(() => undefined));
    return r;
  });
  if (!copia) return red;
  event.waitUntil(red.catch(() => undefined));
  const tarde = new Promise((listo) => setTimeout(() => listo(copia), ESPERA_MS));
  // A 5xx is the hosting being down, not an answer for the waiter.
  return Promise.race([red.then((r) => (r.status >= 500 ? copia : r)).catch(() => copia), tarde]);
}

async function abrirEntrada(event) {
  try {
    return await fetch(event.request);
  } catch (error) {
    // Only a waiter's device has the copy: a diner sees the browser's own message.
    if (await (await caches.open(CACHE)).match(MOZO)) return Response.redirect(MOZO, 302);
    throw error;
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (request.mode === "navigate" && url.origin === self.location.origin) {
    if (ES_MOZO.test(url.pathname)) event.respondWith(abrirMozo(event));
    else if (ENTRADAS.includes(url.pathname)) event.respondWith(abrirEntrada(event));
    return;
  }
  if (CLERK.test(request.url)) {
    // From the network as always; the copy only when there is none.
    event.respondWith(fetch(request).catch(async (error) => (await (await caches.open(CACHE)).match(request.url)) || Promise.reject(error)));
    return;
  }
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
