const idleTimeoutMs = 1500;

type PageWindow = Window & typeof globalThis;

export function runAfterInitialLoad(callback: () => void, win: PageWindow = window) {
  let cancelled = false;

  const run = () => {
    if (!cancelled) callback();
  };

  const scheduleIdle = () => {
    if (typeof win.requestIdleCallback === "function") {
      win.requestIdleCallback(run, { timeout: idleTimeoutMs });
      return;
    }

    win.setTimeout(run, 0);
  };

  if (win.document.readyState === "complete") {
    scheduleIdle();
  } else {
    win.addEventListener("load", scheduleIdle, { once: true });
  }

  return () => {
    cancelled = true;
    win.removeEventListener("load", scheduleIdle);
  };
}

export function ensureManifestLink(doc: Document = document) {
  const existing = doc.querySelector<HTMLLinkElement>('link[rel~="manifest"]');
  if (existing) return existing;

  const manifest = doc.createElement("link");
  manifest.rel = "manifest";
  manifest.href = "/manifest.webmanifest";
  doc.head.appendChild(manifest);
  return manifest;
}
