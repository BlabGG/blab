import { app, ipcMain, Notification } from "electron";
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

  ipcMain.on("window-control", (_event, action: "close" | "minimize" | "maximize") => {
    const win = getMainWindow();
    if (!win) return;

    if (action === "close") {
      win.close();
      return;
    }

    if (action === "minimize") {
      win.minimize();
      return;
    }

    win.setFullScreen(!win.isFullScreen());
  });
}
