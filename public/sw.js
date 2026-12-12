/* Nifty Intelligence service worker.
   Honesty rule: market data is NEVER cached. /api/ requests always go to the
   network, so the app can never present stale prices as fresh. Only the app
   shell and static assets are cached, versioned so updates replace cleanly. */
const VERSION = "nifty-pwa-v1";
const SHELL_CACHE = `${VERSION}-shell`;
const STATIC_CACHE = `${VERSION}-static`;
const SHELL_URLS = [
  "/",
  "/index.html",
  "/manifest.webmanifest",
  "/logo.svg",
  "/logo-light.svg",
  "/favicon.svg",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/maskable-512.png"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then(cache => cache.addAll(SHELL_URLS))
      .catch(() => undefined) // a missing optional asset must not block install
  );
  // No skipWaiting here: an updated worker waits until the user accepts the
  // in-app "update available" prompt (or all tabs close), so a session is
  // never swapped mid-research. First install activates immediately anyway.
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => !key.startsWith(VERSION)).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", event => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", event => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // fonts etc: browser default

  // Market/research data: network only, never cached, never faked offline.
  if (url.pathname.startsWith("/api/")) {
    event.respondWith(fetch(request));
    return;
  }

  // Navigations: fresh shell when online; cached shell when offline (the app
  // itself then shows its offline banner and last-saved snapshot timestamps).
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then(response => {
          const copy = response.clone();
          caches.open(SHELL_CACHE).then(cache => cache.put("/index.html", copy));
          return response;
        })
        .catch(() => caches.match("/index.html", { ignoreSearch: true })
          .then(cached => cached || new Response(
            "<!doctype html><title>Nifty Intelligence — offline</title><body style=\"font-family:system-ui;background:#0b1019;color:#f1f5f9;padding:2rem\"><h1>You are offline</h1><p>Nifty Intelligence needs a connection for market data. Reconnect and reopen the app; nothing shown offline is live.</p></body>",
            { headers: { "Content-Type": "text/html; charset=utf-8" } }
          )))
    );
    return;
  }

  // Static assets (hashed JS/CSS, icons, manifest): cache-first, then network
  // with cache fill. Hashed filenames make staleness impossible across builds.
  const isStatic = url.pathname.startsWith("/assets/")
    || url.pathname.startsWith("/icons/")
    || /\.(?:js|css|svg|png|webmanifest|woff2?)$/.test(url.pathname);
  if (isStatic) {
    event.respondWith(
      caches.match(request, { ignoreSearch: true }).then(cached => {
        if (cached) return cached;
        return fetch(request).then(response => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(STATIC_CACHE).then(cache => cache.put(request, copy));
          }
          return response;
        });
      })
    );
  }
});
