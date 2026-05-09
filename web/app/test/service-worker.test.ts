import { describe, expect, it, vi } from "vitest";
import serviceWorkerSource from "../../public/sw.js?raw";

type ServiceWorkerListeners = Map<string, (event: any) => void>;
type MockWindowClient = {
  visibilityState: string;
  focused: boolean;
};

function loadServiceWorker() {
  const listeners: ServiceWorkerListeners = new Map();
  const cacheDelete = vi.fn(() => Promise.resolve(true));
  const clientsClaim = vi.fn(() => Promise.resolve());
  const clientsMatchAll = vi.fn<() => Promise<MockWindowClient[]>>(() => Promise.resolve([]));
  const cachePut = vi.fn(() => Promise.resolve());
  const cacheOpen = vi.fn(() => Promise.resolve({ put: cachePut }));
  const showNotification = vi.fn(() => Promise.resolve());

  const self = {
    addEventListener: vi.fn((event: string, listener: (event: any) => void) => {
      listeners.set(event, listener);
    }),
    clients: {
      claim: clientsClaim,
      matchAll: clientsMatchAll,
    },
    location: {
      origin: "https://app.blab.test",
    },
    registration: {
      showNotification,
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
      open: cacheOpen,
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
    cacheOpen,
    cachePut,
    clientsClaim,
    clientsMatchAll,
    showNotification,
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

  it("shows push notifications when a client is visible but not focused", async () => {
    const { listeners, clientsMatchAll, cachePut, showNotification } = loadServiceWorker();
    clientsMatchAll.mockResolvedValueOnce([{ visibilityState: "visible", focused: false }]);
    const waitUntil = vi.fn();

    listeners.get("push")?.({
      data: {
        json: () => ({
          title: "Mentioned in #general",
          body: "@root test",
          tag: "mention-1",
          url: "/channels/general",
        }),
      },
      waitUntil,
    });

    expect(waitUntil).toHaveBeenCalledTimes(1);
    await waitUntil.mock.calls[0][0];
    expect(cachePut).toHaveBeenCalled();
    expect(showNotification).toHaveBeenCalledWith(
      "Mentioned in #general",
      expect.objectContaining({
        body: "@root test",
        tag: "mention-1",
        renotify: true,
        silent: false,
        data: { url: "/channels/general" },
      }),
    );
  });

  it("suppresses push notifications only when a client is focused", async () => {
    const { listeners, clientsMatchAll, cachePut, showNotification } = loadServiceWorker();
    clientsMatchAll.mockResolvedValueOnce([{ visibilityState: "visible", focused: true }]);
    const waitUntil = vi.fn();

    listeners.get("push")?.({
      data: {
        json: () => ({
          title: "Mentioned in #general",
          body: "@root test",
          tag: "mention-1",
          url: "/channels/general",
        }),
      },
      waitUntil,
    });

    expect(waitUntil).toHaveBeenCalledTimes(1);
    await waitUntil.mock.calls[0][0];
    expect(cachePut).not.toHaveBeenCalled();
    expect(showNotification).not.toHaveBeenCalled();
  });
});
