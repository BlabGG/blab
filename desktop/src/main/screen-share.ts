import { desktopCapturer, ipcMain, session } from "electron";
import { getMainWindow } from "./index";

export function setupScreenShare(): void {
  session.defaultSession.setDisplayMediaRequestHandler(async (_request, callback) => {
    const sources = await desktopCapturer.getSources({
      types: ["window", "screen"],
      thumbnailSize: { width: 300, height: 200 },
    });

    const win = getMainWindow();
    if (!win) {
      callback({});
      return;
    }

    const serialized = sources.map((s) => ({
      id: s.id,
      name: s.name,
      thumbnail: s.thumbnail.toDataURL(),
      appIcon: s.appIcon?.toDataURL() ?? null,
    }));

    win.webContents.send("screen-share-sources", serialized);

    ipcMain.once("screen-share-selected", (_event, sourceId: string | null) => {
      if (!sourceId) {
        callback({});
        return;
      }
      const selected = sources.find((s) => s.id === sourceId);
      if (!selected) {
        callback({});
        return;
      }
      callback({ video: selected });
    });
  });
}
