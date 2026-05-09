import { app, BrowserWindow, ipcMain, Notification } from "electron";
import { getMainWindow } from "./index";

const activeNotifications = new Set<Notification>();

export function registerIpcHandlers(): void {
  ipcMain.handle("show-notification", (_event, title: string, body: string, opts?: { tag?: string; url?: string }) => {
    if (!Notification.isSupported()) {
      return { ok: false, reason: "unsupported" };
    }

    return new Promise<{ ok: boolean; reason?: string }>((resolve) => {
      const notification = new Notification({
        title,
        body,
        silent: false,
        sound: "default",
      });
      let settled = false;
      activeNotifications.add(notification);

      const finish = (result: { ok: boolean; reason?: string }) => {
        if (settled) return;
        settled = true;
        resolve(result);
      };

      const release = () => {
        activeNotifications.delete(notification);
      };

      notification.on("show", () => {
        finish({ ok: true });
      });

      notification.on("failed", (_event, error) => {
        release();
        finish({ ok: false, reason: error || "failed" });
      });

      notification.on("close", () => {
        release();
      });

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

      setTimeout(() => {
        if (!settled) {
          finish({ ok: false, reason: "show-timeout" });
        }
      }, 1500);

      notification.show();
    });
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
