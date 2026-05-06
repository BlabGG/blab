import { StrictMode, startTransition } from "react";
import { hydrateRoot } from "react-dom/client";
import { HydratedRouter } from "react-router/dom";
import {
  initBrowserSentry,
  sentryReactRouterInstrumentation,
} from "./observability/sentry";
import { useMultiServerStore } from "./stores/multiServerStore";
import { useUIStore } from "./stores/uiStore";
import { ensureManifestLink, runAfterInitialLoad } from "./utils/pwa";

initBrowserSentry("web");

function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;

  const hadServiceWorkerController = !!navigator.serviceWorker.controller;
  let reloadingForServiceWorkerUpdate = false;

  navigator.serviceWorker
    .register("/sw.js", { updateViaCache: "none" })
    .then((registration) => {
      const promptForRefresh = () => {
        const hasServers = useMultiServerStore.getState().servers.length > 0;
        const activateUpdate = async () => {
          registration.waiting?.postMessage({ type: "SKIP_WAITING" });
        };

        if (!hasServers) {
          activateUpdate();
          return;
        }
        useUIStore.getState().setSWNeedsRefresh(activateUpdate);
      };

      if (registration.waiting) promptForRefresh();

      registration.addEventListener("updatefound", () => {
        const installing = registration.installing;
        if (!installing) return;
        installing.addEventListener("statechange", () => {
          if (
            installing.state === "installed"
            && navigator.serviceWorker.controller
            && registration.waiting
          ) {
            promptForRefresh();
          }
        });
      });

      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (!hadServiceWorkerController || reloadingForServiceWorkerUpdate) return;
        reloadingForServiceWorkerUpdate = true;
        window.location.reload();
      });

      setInterval(() => {
        registration.update().catch(() => {});
      }, 60 * 60 * 1000);
    })
    .catch(() => {});
}

startTransition(() => {
  hydrateRoot(
    document,
    <StrictMode>
      <HydratedRouter unstable_instrumentations={[sentryReactRouterInstrumentation]} />
    </StrictMode>,
  );
});

runAfterInitialLoad(() => {
  ensureManifestLink();
  registerServiceWorker();
});
