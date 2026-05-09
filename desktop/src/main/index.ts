import { app, BrowserWindow, Menu, shell, session, nativeImage } from "electron";
import type { NativeImage } from "electron";
import { join } from "path";
import { is } from "@electron-toolkit/utils";
import { setupTray } from "./tray";
import { registerIpcHandlers } from "./ipc";
import { setupUpdater } from "./updater";
import { setupDeepLinks } from "./deeplinks";
import { setupScreenShare } from "./screen-share";
import { initMainSentry } from "./sentry";

initMainSentry();

let mainWindow: BrowserWindow | null = null;

const appIcon = nativeImage.createFromPath(
  join(__dirname, "../../build/icon.png"),
);

function createInsetIcon(icon: NativeImage, scale = 0.86): NativeImage {
  if (icon.isEmpty()) return icon;

  const { width, height } = icon.getSize();
  if (width <= 0 || height <= 0) return icon;

  const clampedScale = Math.min(Math.max(scale, 0.1), 1);
  if (clampedScale === 1) return icon;

  const innerWidth = Math.max(1, Math.round(width * clampedScale));
  const innerHeight = Math.max(1, Math.round(height * clampedScale));
  const insetX = Math.floor((width - innerWidth) / 2);
  const insetY = Math.floor((height - innerHeight) / 2);

  const resized = icon.resize({
    width: innerWidth,
    height: innerHeight,
    quality: "best",
  });
  const resizedBitmap = resized.toBitmap();
  const outputBitmap = Buffer.alloc(width * height * 4, 0);

  // Blend by row into a transparent canvas to reduce visual dock size.
  for (let y = 0; y < innerHeight; y += 1) {
    const srcStart = y * innerWidth * 4;
    const srcEnd = srcStart + innerWidth * 4;
    const destStart = ((y + insetY) * width + insetX) * 4;
    resizedBitmap.copy(outputBitmap, destStart, srcStart, srcEnd);
  }

  return nativeImage.createFromBitmap(outputBitmap, {
    width,
    height,
  });
}

function createWindow(): void {
  const usesNativeTitleBar = process.platform === "darwin";
  const preloadPath = join(__dirname, "../preload/index.js");

  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    icon: appIcon,
    ...(usesNativeTitleBar
      ? {
          titleBarStyle: "hiddenInset" as const,
          trafficLightPosition: { x: 13, y: 12 },
        }
      : {
          frame: false,
          autoHideMenuBar: true,
        }),
    backgroundColor: "#0f121a",
    show: false,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      sandbox: true,
    },
  });

  mainWindow.on("ready-to-show", () => {
    mainWindow?.show();
    sendWindowState();
  });

  mainWindow.on("maximize", sendWindowState);
  mainWindow.on("unmaximize", sendWindowState);
  mainWindow.on("restore", sendWindowState);
  mainWindow.on("enter-full-screen", sendWindowState);
  mainWindow.on("leave-full-screen", sendWindowState);
  mainWindow.on("focus", sendWindowState);
  mainWindow.on("blur", sendWindowState);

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
  if (process.platform !== "darwin") {
    Menu.setApplicationMenu(null);
  }

  if (process.platform === "darwin" && app.dock && !appIcon.isEmpty()) {
    app.dock.setIcon(createInsetIcon(appIcon));
  }

  // Auto-grant microphone and camera permissions for LiveKit
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    const allowed = ["media", "microphone", "camera", "display-capture"];
    callback(allowed.includes(permission));
  });

  registerIpcHandlers();

  createWindow();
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

function sendWindowState(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;

  mainWindow.webContents.send("window-state-change", {
    isMaximized: mainWindow.isMaximized() || mainWindow.isFullScreen(),
    isFocused: mainWindow.isFocused(),
  });
}
