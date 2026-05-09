self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

const PENDING_NAV_CACHE = "sw-pending-nav";
const PENDING_NAV_KEY = "/_pending-nav";
const LEGACY_CACHE_NAMES = ["app-navigation"];

// Navigations intentionally fall through to Caddy/browser caching so old app
// shells cannot outlive the HTTP cache policy.
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      await Promise.all(LEGACY_CACHE_NAMES.map((name) => caches.delete(name)));
      await self.clients.claim();
    })(),
  );
});

async function writePendingNav(url) {
  const cache = await caches.open(PENDING_NAV_CACHE);
  await cache.put(
    PENDING_NAV_KEY,
    new Response(JSON.stringify({ url, ts: Date.now() })),
  );
}

self.addEventListener("push", (event) => {
  if (!event.data) {
    return;
  }

  const payload = event.data.json();
  const { title, body, tag, url } = payload;

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (clients) => {
      const hasFocusedClient = clients.some((c) => c.focused);
      if (hasFocusedClient) {
        return;
      }

      await writePendingNav(url || "/");

      return self.registration.showNotification(title || "Blab", {
        body: body || "",
        icon: "/pwa-192x192.png",
        badge: "/pwa-192x192.png",
        tag: tag || undefined,
        renotify: !!tag,
        silent: false,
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
