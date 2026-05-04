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

}
