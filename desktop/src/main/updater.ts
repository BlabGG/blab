import { app, BrowserWindow, ipcMain } from "electron";
import { autoUpdater } from "electron-updater";
import type { UpdateInfo } from "electron-updater";

const ONE_HOUR = 60 * 60 * 1000;

type UpdateCheckMode = "boot" | "runtime";

interface UpdaterState {
  available: boolean;
  version: string | null;
  downloaded: boolean;
  downloading: boolean;
  checking: boolean;
  error: string | null;
}

const updaterState: UpdaterState = {
  available: false,
  version: null,
  downloaded: false,
  downloading: false,
  checking: false,
  error: null,
};

let updateInfo: UpdateInfo | null = null;
let updateDownloaded = false;
let checkPromise: Promise<void> | null = null;
let installWhenDownloaded = false;
let registeredIpcHandlers = false;

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function setUpdaterState(patch: Partial<UpdaterState>): void {
  Object.assign(updaterState, patch);

  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.webContents.send("updater:state-change", { ...updaterState });
    }
  }
}

function installDownloadedUpdate(): void {
  if (!updateDownloaded) return;

  setImmediate(() => {
    autoUpdater.quitAndInstall(true, true);
  });
}

async function downloadAndInstallUpdate(): Promise<void> {
  if (!app.isPackaged) {
    throw new Error("Updates are only available in packaged builds.");
  }

  installWhenDownloaded = true;

  if (updateDownloaded) {
    installDownloadedUpdate();
    return;
  }

  if (!updateInfo) {
    await checkForUpdates("runtime");
  }

  if (!updateInfo) {
    throw new Error("No update is currently available.");
  }

  setUpdaterState({
    available: true,
    downloading: true,
    error: null,
    version: updateInfo.version,
  });

  await autoUpdater.downloadUpdate();
}

async function doCheckForUpdates(mode: UpdateCheckMode): Promise<void> {
  if (!app.isPackaged) return;

  setUpdaterState({ checking: true, error: null });

  try {
    const result = await autoUpdater.checkForUpdates();

    if (!result?.isUpdateAvailable) {
      setUpdaterState({
        available: false,
        version: null,
        downloaded: false,
        downloading: false,
        checking: false,
        error: null,
      });
      updateInfo = null;
      updateDownloaded = false;
      installWhenDownloaded = false;
      return;
    }

    updateInfo = result.updateInfo;
    updateDownloaded = false;
    installWhenDownloaded = mode === "boot";

    setUpdaterState({
      available: true,
      version: result.updateInfo.version,
      downloaded: false,
      downloading: mode === "boot",
      checking: false,
      error: null,
    });

    if (mode === "boot") {
      await downloadAndInstallUpdate();
    }
  } catch (error) {
    setUpdaterState({
      checking: false,
      downloading: false,
      error: getErrorMessage(error),
    });
  }
}

function checkForUpdates(mode: UpdateCheckMode): Promise<void> {
  if (checkPromise) return checkPromise;

  checkPromise = doCheckForUpdates(mode).finally(() => {
    checkPromise = null;
  });

  return checkPromise;
}

function registerUpdaterIpcHandlers(): void {
  if (registeredIpcHandlers) return;
  registeredIpcHandlers = true;

  ipcMain.handle("updater:get-state", () => ({ ...updaterState }));

  ipcMain.handle("updater:install-now", async () => {
    try {
      await downloadAndInstallUpdate();
      return { ok: true as const };
    } catch (error) {
      const message = getErrorMessage(error);
      setUpdaterState({ downloading: false, error: message });
      return { ok: false as const, error: message };
    }
  });
}

export function setupUpdater(): void {
  registerUpdaterIpcHandlers();

  // Don't check for updates in development
  if (!app.isPackaged) return;

  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;

  autoUpdater.on("error", (err) => {
    console.error("Auto-updater error:", err);
    setUpdaterState({
      checking: false,
      downloading: false,
      error: getErrorMessage(err),
    });
  });

  autoUpdater.on("update-downloaded", (event) => {
    updateDownloaded = true;
    updateInfo = event;
    setUpdaterState({
      available: true,
      version: event.version,
      downloaded: true,
      downloading: false,
      checking: false,
      error: null,
    });

    if (installWhenDownloaded) {
      installDownloadedUpdate();
    }
  });

  void checkForUpdates("boot");

  const updateCheckTimer = setInterval(() => {
    void checkForUpdates("runtime");
  }, ONE_HOUR);

  updateCheckTimer.unref?.();
}
