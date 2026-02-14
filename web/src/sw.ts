/// <reference lib="webworker" />
import { precacheAndRoute, createHandlerBoundToURL } from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";

declare let self: ServiceWorkerGlobalScope;

// Precache all assets built by Vite
precacheAndRoute(self.__WB_MANIFEST);

// Navigation fallback — serve index.html for all navigations except API/RTC
const handler = createHandlerBoundToURL("/index.html");
const navigationRoute = new NavigationRoute(handler, {
  denylist: [/^\/api\//, /^\/rtc\//],
});
registerRoute(navigationRoute);

// Push notification handler
self.addEventListener("push", (event) => {
  if (!event.data) return;

  const payload = event.data.json();
  const { title, body, tag, url } = payload;

  event.waitUntil(
    self.registration.showNotification(title || "Banter", {
      body: body || "",
      icon: "/pwa-192x192.png",
      badge: "/pwa-192x192.png",
      tag: tag || undefined,
      data: { url: url || "/" },
    }),
  );
});

// Notification click handler
self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const url = event.notification.data?.url || "/";

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      // Try to focus an existing window
      for (const client of clientList) {
        if ("focus" in client) {
          client.focus();
          client.postMessage({ type: "navigate", url });
          return;
        }
      }
      // No existing window — open a new one
      return self.clients.openWindow(url);
    }),
  );
});
