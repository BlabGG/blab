import { describe, expect, it, vi } from "vitest";
import { ensureManifestLink, runAfterInitialLoad } from "./pwa";

describe("ensureManifestLink", () => {
  it("adds the web manifest link once", () => {
    document.head.innerHTML = "";

    const first = ensureManifestLink(document);
    const second = ensureManifestLink(document);

    expect(first).toBe(second);
    expect(first.rel).toBe("manifest");
    expect(first.getAttribute("href")).toBe("/manifest.webmanifest");
    expect(document.querySelectorAll('link[rel~="manifest"]')).toHaveLength(1);
  });
});

describe("runAfterInitialLoad", () => {
  it("uses requestIdleCallback after an already-complete load", () => {
    const callback = vi.fn();
    const requestIdleCallback = vi.fn((cb: IdleRequestCallback) => {
      cb({ didTimeout: false, timeRemaining: () => 10 });
      return 1;
    });

    runAfterInitialLoad(callback, {
      document: { readyState: "complete" },
      requestIdleCallback,
      setTimeout: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    } as unknown as Window & typeof globalThis);

    expect(requestIdleCallback).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it("waits for load before falling back to a timeout", () => {
    const callback = vi.fn();
    let loadListener: (() => void) | undefined;
    let timeoutCallback: (() => void) | undefined;
    const addEventListener = vi.fn((event: string, listener: EventListenerOrEventListenerObject) => {
      if (event === "load" && typeof listener === "function") {
        loadListener = listener as () => void;
      }
    });
    const setTimeout = vi.fn((cb: () => void) => {
      timeoutCallback = cb;
      return 1;
    });

    runAfterInitialLoad(callback, {
      document: { readyState: "loading" },
      requestIdleCallback: undefined,
      setTimeout,
      addEventListener,
      removeEventListener: vi.fn(),
    } as unknown as Window & typeof globalThis);

    expect(callback).not.toHaveBeenCalled();
    expect(setTimeout).not.toHaveBeenCalled();

    loadListener?.();
    expect(setTimeout).toHaveBeenCalledTimes(1);
    expect(callback).not.toHaveBeenCalled();

    timeoutCallback?.();
    expect(callback).toHaveBeenCalledTimes(1);
  });
});
