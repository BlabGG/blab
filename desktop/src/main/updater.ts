import { autoUpdater } from "electron-updater";
import { app } from "electron";

const FOUR_HOURS = 4 * 60 * 60 * 1000;

export function setupUpdater(): void {
  // Don't check for updates in development
  if (!app.isPackaged) return;

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on("error", (err) => {
    console.error("Auto-updater error:", err);
  });

  // Check on launch
  autoUpdater.checkForUpdatesAndNotify().catch(() => {});

  // Check periodically
  setInterval(() => {
    autoUpdater.checkForUpdatesAndNotify().catch(() => {});
  }, FOUR_HOURS);
}
