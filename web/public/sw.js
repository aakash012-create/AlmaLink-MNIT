/* Minimal Service Worker for LinkUp MNIT (iOS 16.4+ PWA & Android/Desktop Web Push).
 * Caches ONLY immutable branding icons & SVG illustrations (/assets/, /almalink-logo-*.png).
 * Deliberately does NOT cache API or HTML pages so auth/data always stays fresh.
 */

const STATIC_CACHE = "linkup-static-v1";

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== STATIC_CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const isStaticAsset =
    url.pathname.startsWith("/assets/") || /^\/almalink-logo-\d+\.png$/.test(url.pathname);
  if (!isStaticAsset) return;

  event.respondWith(
    caches.open(STATIC_CACHE).then(async (cache) => {
      const cached = await cache.match(req);
      const networkPromise = fetch(req)
        .then((res) => {
          if (res && res.ok) cache.put(req, res.clone());
          return res;
        })
        .catch(() => cached);
      return cached || networkPromise;
    })
  );
});

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { title: "LinkUp MNIT", body: event.data ? event.data.text() : "" };
  }
  const title = payload.title || "LinkUp MNIT";
  const body = payload.body || "You have a new campus update.";
  const rawPath = typeof payload.open_path === "string" ? payload.open_path : "/messages";
  const safePath = rawPath.startsWith("/") && !rawPath.startsWith("//") ? rawPath : "/messages";

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/almalink-logo-120.png",
      badge: "/almalink-logo-120.png",
      data: { open_path: safePath },
      tag: payload.tag || "almalink-update",
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const rawPath = (event.notification.data && event.notification.data.open_path) || "/messages";
  const safePath = typeof rawPath === "string" && rawPath.startsWith("/") && !rawPath.startsWith("//")
    ? rawPath
    : "/messages";
  const targetUrl = new URL(safePath, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url.startsWith(self.location.origin) && "focus" in client) {
          if ("navigate" in client) {
            return client.navigate(targetUrl).then((c) => (c ? c.focus() : client.focus()));
          }
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
