import { useEffect } from "react";
import { isElectron } from "../platform";
import { getVAPIDKey, subscribePush } from "../api/client";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export default function usePushNotifications(permission: NotificationPermission) {
  useEffect(() => {
    // Electron uses native notifications via IPC, not VAPID web push
    if (isElectron) return;
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) return;
    if (permission !== "granted") return;

    let cancelled = false;

    (async () => {
      try {
        const { key } = await getVAPIDKey();
        if (!key || cancelled) return;

        const registration = await navigator.serviceWorker.ready;
        let subscription = await registration.pushManager.getSubscription();

        if (!subscription) {
          subscription = await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(key) as BufferSource,
          });
        }

        if (cancelled) return;

        const json = subscription.toJSON();
        await subscribePush(json);
      } catch (err) {
        console.error("Push subscription failed:", err);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [permission]);
}
