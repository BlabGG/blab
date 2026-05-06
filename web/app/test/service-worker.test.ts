import { describe, expect, it, vi } from "vitest";
import serviceWorkerSource from "../../public/sw.js?raw";

type ServiceWorkerListeners = Map<string, (event: any) => void>;

function loadServiceWorker() {
  const listeners: ServiceWorkerListeners = new Map();
  const cacheDelete = vi.fn(() => Promise.resolve(true));
  const clientsClaim = vi.fn(() => Promise.resolve());

  const self = {
    addEventListener: vi.fn((event: string, listener: (event: any) => void) => {
      listeners.set(event, listener);
    }),
    clients: {
      claim: clientsClaim,
    },
    location: {
      origin: "https://app.blab.test",
    },
    registration: {
      showNotification: vi.fn(),
    },
  };

  const evaluate = new Function(
    "self",
    "caches",
    "Date",
    "JSON",
    "Promise",
    "Response",
    "URL",
    serviceWorkerSource,
  );

  evaluate(
    self,
    {
      delete: cacheDelete,
      open: vi.fn(),
    },
    Date,
    JSON,
    Promise,
    Response,
    URL,
  );

  return {
    listeners,
    cacheDelete,
    clientsClaim,
  };
}

describe("service worker", () => {
  it("does not intercept fetches, leaving app shell caching to HTTP headers", () => {
    const { listeners } = loadServiceWorker();

    expect(listeners.has("fetch")).toBe(false);
  });

  it("cleans up the previous navigation cache on activation", async () => {
    const { listeners, cacheDelete, clientsClaim } = loadServiceWorker();
    const waitUntil = vi.fn();

    listeners.get("activate")?.({ waitUntil });

    expect(waitUntil).toHaveBeenCalledTimes(1);
    await waitUntil.mock.calls[0][0];
    expect(cacheDelete).toHaveBeenCalledWith("app-navigation");
    expect(clientsClaim).toHaveBeenCalledTimes(1);
  });
});
