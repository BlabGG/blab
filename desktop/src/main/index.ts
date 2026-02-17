import { app, BrowserWindow, shell, session, nativeImage } from "electron";
import { join } from "path";
import { is } from "@electron-toolkit/utils";
import { setupTray } from "./tray";
import { registerIpcHandlers } from "./ipc";
import { setupUpdater } from "./updater";
import { setupDeepLinks } from "./deeplinks";
import { setupScreenShare } from "./screen-share";

let mainWindow: BrowserWindow | null = null;

const appIcon = nativeImage.createFromPath(
  join(__dirname, "../../build/icon.png"),
);

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    icon: appIcon,
    titleBarStyle: "hiddenInset",
    trafficLightPosition: { x: 16, y: 12 },
    backgroundColor: "#1a1a2e",
    show: false,
    webPreferences: {
      preload: join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      sandbox: true,
    },
  });

  mainWindow.on("ready-to-show", () => {
    mainWindow?.show();
  });

  // Open external links in default browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("http://") || url.startsWith("https://")) {
      shell.openExternal(url);
    }
    return { action: "deny" };
  });

  // Load the renderer
  if (is.dev && process.env["ELECTRON_RENDERER_URL"]) {
    mainWindow.loadURL(process.env["ELECTRON_RENDERER_URL"]);
  } else {
    mainWindow.loadFile(join(__dirname, "../renderer/index.html"));
  }
}

app.whenReady().then(() => {
  if (process.platform === "darwin" && app.dock && !appIcon.isEmpty()) {
    app.dock.setIcon(appIcon);
  }

  // Auto-grant microphone and camera permissions for LiveKit
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    const allowed = ["media", "microphone", "camera", "display-capture"];
    callback(allowed.includes(permission));
  });

  createWindow();
  registerIpcHandlers();
  setupScreenShare();
  setupTray();
  setupUpdater();
  setupDeepLinks();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    } else {
      mainWindow?.show();
    }
  });
});

// macOS: keep running when all windows closed
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

export function getMainWindow(): BrowserWindow | null {
  return mainWindow;
}
