self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

const NAV_CACHE = "app-navigation";
const PENDING_NAV_CACHE = "sw-pending-nav";
const PENDING_NAV_KEY = "/_pending-nav";

async function networkFirstNavigation(request) {
  const cache = await caches.open(NAV_CACHE);
  try {
    const response = await fetch(request);
    cache.put(request, response.clone());
    return response;
  } catch {
    const cached = await cache.match(request);
    if (cached) return cached;
    const fallback = await cache.match("/");
    return fallback || Response.error();
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.mode !== "navigate") return;

  const url = new URL(request.url);
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/rtc/")) return;

  event.respondWith(networkFirstNavigation(request));
});

async function writePendingNav(url) {
  const cache = await caches.open(PENDING_NAV_CACHE);
  await cache.put(
    PENDING_NAV_KEY,
    new Response(JSON.stringify({ url, ts: Date.now() })),
  );
}

self.addEventListener("push", (event) => {
  if (!event.data) return;

  const payload = event.data.json();
  const { title, body, tag, url } = payload;

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (clients) => {
      const hasFocusedClient = clients.some((c) => c.visibilityState === "visible");
      if (hasFocusedClient) return;

      await writePendingNav(url || "/");

      return self.registration.showNotification(title || "Blab", {
        body: body || "",
        icon: "/pwa-192x192.png",
        badge: "/pwa-192x192.png",
        tag: tag || undefined,
        data: { url: url || "/" },
      });
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const url = event.notification.data?.url || "/";
  const targetUrl = new URL(url, self.location.origin).href;

  event.waitUntil(
    (async () => {
      await writePendingNav(url);

      const clientList = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });

      for (const client of clientList) {
        if ("focus" in client) {
          const focused = await client.focus();
          focused.postMessage({ type: "navigate", url });
          return;
        }
      }

      await self.clients.openWindow(targetUrl);
    })(),
  );
});
