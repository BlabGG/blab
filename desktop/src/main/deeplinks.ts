import { app } from "electron";
import { getMainWindow } from "./index";

const PROTOCOL = "banter";

export function setupDeepLinks(): void {
  // Register protocol for deep links
  if (process.defaultApp) {
    if (process.argv.length >= 2) {
      app.setAsDefaultProtocolClient(PROTOCOL, process.execPath, [process.argv[1]]);
    }
  } else {
    app.setAsDefaultProtocolClient(PROTOCOL);
  }

  // Single instance lock — focus existing window on second launch
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    app.quit();
    return;
  }

  app.on("second-instance", (_event, argv) => {
    const win = getMainWindow();
    if (win) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    }

    // On Windows/Linux, the deep link URL is in argv
    const url = argv.find((arg) => arg.startsWith(`${PROTOCOL}://`));
    if (url) {
      handleDeepLink(url);
    }
  });

  // macOS: handle open-url events
  app.on("open-url", (event, url) => {
    event.preventDefault();
    handleDeepLink(url);
  });

  // Handle URL from launch arguments (Windows/Linux)
  const launchUrl = process.argv.find((arg) => arg.startsWith(`${PROTOCOL}://`));
  if (launchUrl) {
    app.whenReady().then(() => handleDeepLink(launchUrl));
  }
}

function handleDeepLink(url: string): void {
  const win = getMainWindow();
  if (!win) return;

  // Convert banter://path to /path for in-app navigation
  try {
    const parsed = new URL(url);
    const path = parsed.pathname || "/";
    win.webContents.send("deep-link", path);
  } catch {
    // Invalid URL, ignore
  }
}
