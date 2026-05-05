import { app, Tray, Menu, nativeImage } from "electron";
import type { NativeImage } from "electron";
import { join } from "path";
import { getMainWindow } from "./index";

let tray: Tray | null = null;

export function setupTray(): void {
  // Use a template image for macOS (auto dark/light mode)
  const iconPath = join(__dirname, "../../build/trayTemplate.png");
  let icon: NativeImage;

  try {
    icon = nativeImage.createFromPath(iconPath);
  } catch {
    // Fallback: create a simple 16x16 empty icon if no icon file exists
    icon = nativeImage.createEmpty();
  }

  if (icon.isEmpty()) {
    // If no tray icon is available yet, skip tray setup
    return;
  }

  tray = new Tray(icon);
  tray.setToolTip("Blab");

  const contextMenu = Menu.buildFromTemplate([
    {
      label: "Show Blab",
      click: () => {
        const win = getMainWindow();
        if (win) {
          win.show();
          win.focus();
        }
      },
    },
    { type: "separator" },
    {
      label: "Quit",
      click: () => {
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);

  tray.on("click", () => {
    const win = getMainWindow();
    if (win) {
      if (win.isVisible()) {
        win.focus();
      } else {
        win.show();
      }
    }
  });
}
