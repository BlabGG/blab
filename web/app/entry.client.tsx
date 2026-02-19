import { StrictMode, startTransition } from "react";
import { hydrateRoot } from "react-dom/client";
import { HydratedRouter } from "react-router/dom";
import { registerSW } from "virtual:pwa-register";
import { useMultiServerStore } from "./stores/multiServerStore";
import { useUIStore } from "./stores/uiStore";

const updateSW = registerSW({
  onNeedRefresh() {
    const hasServers = useMultiServerStore.getState().servers.length > 0;
    if (!hasServers) {
      // Not logged in — silently update; a reload on the login page is fine.
      updateSW();
    } else {
      // Logged in — let the user choose when to reload.
      useUIStore.getState().setSWNeedsRefresh(() => updateSW());
    }
  },
  onRegisteredSW(_swUrl, registration) {
    if (registration) {
      setInterval(() => registration.update(), 60 * 60 * 1000);
    }
  },
});

startTransition(() => {
  hydrateRoot(
    document,
    <StrictMode>
      <HydratedRouter />
    </StrictMode>,
  );
});
