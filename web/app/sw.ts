/// <reference lib="webworker" />
import { precacheAndRoute } from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";
import { NetworkFirst } from "workbox-strategies";

declare let self: ServiceWorkerGlobalScope;

// When the app decides it's time to update, it sends SKIP_WAITING to
// activate this new service worker. This avoids the disruptive mid-session
// reload that happens with unconditional skipWaiting().
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("activate", (event) =>
  event.waitUntil(self.clients.claim()),
);

// Precache all assets built by Vite
precacheAndRoute(self.__WB_MANIFEST);

// React Router generates index.html late in the build, so it may not always
// be available in the precache manifest. Use network-first for navigations
// (server rewrites to /index.html) with cache fallback when offline.
const navigationRoute = new NavigationRoute(
  new NetworkFirst({
    cacheName: "app-navigation",
    networkTimeoutSeconds: 3,
  }),
  {
  denylist: [/^\/api\//, /^\/rtc\//],
  },
);
registerRoute(navigationRoute);

// Cache API bridge for notification navigation.
// On iOS standalone PWAs, notificationclick doesn't reliably fire —
// iOS just brings the app to the foreground. So we write the pending
// navigation URL at PUSH time (which is reliable), and the app reads
// it on visibilitychange → "visible".
const PENDING_NAV_CACHE = "sw-pending-nav";
const PENDING_NAV_KEY = "/_pending-nav";

async function writePendingNav(url: string) {
  const cache = await caches.open(PENDING_NAV_CACHE);
  await cache.put(
    PENDING_NAV_KEY,
    new Response(JSON.stringify({ url, ts: Date.now() })),
  );
}

// Push notification handler
self.addEventListener("push", (event) => {
  if (!event.data) return;

  const payload = event.data.json();
  const { title, body, tag, url } = payload;

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (clients) => {
      // Don't show notification if the app is focused — the in-app
      // real-time WebSocket already handles that case.
      const hasFocusedClient = clients.some((c) => c.visibilityState === "visible");
      if (hasFocusedClient) return;

      // Write the nav target BEFORE showing the notification so it's
      // available when the app wakes up (even if notificationclick never fires).
      await writePendingNav(url || "/");

      return self.registration.showNotification(title || "Banter", {
        body: body || "",
        icon: "/pwa-192x192.png",
        badge: "/pwa-192x192.png",
        tag: tag || undefined,
        data: { url: url || "/" },
      });
    }),
  );
});

// Notification click handler — may not fire on iOS, but works on Android/desktop
self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const url = event.notification.data?.url || "/";
  const targetUrl = new URL(url, self.location.origin).href;

  event.waitUntil(
    (async () => {
      // Refresh the pending nav entry (update timestamp)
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
