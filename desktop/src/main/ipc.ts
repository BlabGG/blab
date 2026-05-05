import { app, BrowserWindow, ipcMain, Notification } from "electron";
import { getMainWindow } from "./index";

export function registerIpcHandlers(): void {
  ipcMain.on("show-notification", (_event, title: string, body: string, opts?: { tag?: string; url?: string }) => {
    const notification = new Notification({ title, body });

    notification.on("click", () => {
      const win = getMainWindow();
      if (win) {
        win.show();
        win.focus();
        if (opts?.url) {
          win.webContents.send("navigate", opts.url);
        }
      }
    });

    notification.show();
  });

  ipcMain.on("set-badge-count", (_event, count: number) => {
    app.setBadgeCount(count);
  });

  ipcMain.on("focus-window", () => {
    const win = getMainWindow();
    if (win) {
      win.show();
      win.focus();
    }
  });

  ipcMain.handle("window:minimize", (event) => {
    BrowserWindow.fromWebContents(event.sender)?.minimize();
  });

  ipcMain.handle("window:toggle-maximize", (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) return;

    if (win.isMaximized()) {
      win.unmaximize();
    } else {
      win.maximize();
    }
  });

  ipcMain.handle("window:close", (event) => {
    BrowserWindow.fromWebContents(event.sender)?.close();
  });

  ipcMain.handle("window:get-state", (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    return {
      isMaximized: !!win && (win.isMaximized() || win.isFullScreen()),
      isFocused: !!win && win.isFocused(),
    };
  });
}
