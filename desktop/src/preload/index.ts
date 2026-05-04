import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("electronAPI", {
  platform: process.platform,

  showNotification: (title: string, body: string, opts?: { tag?: string; url?: string }) => {
    ipcRenderer.send("show-notification", title, body, opts);
  },

  setBadgeCount: (count: number) => {
    ipcRenderer.send("set-badge-count", count);
  },

  focusWindow: () => {
    ipcRenderer.send("focus-window");
  },

  windowControl: (action: "close" | "minimize" | "maximize") => {
    ipcRenderer.send("window-control", action);
  },

  onDeepLink: (callback: (url: string) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, url: string) => callback(url);
    ipcRenderer.on("deep-link", listener);
    return () => {
      ipcRenderer.removeListener("deep-link", listener);
    };
  },

  onNavigate: (callback: (url: string) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, url: string) => callback(url);
    ipcRenderer.on("navigate", listener);
    return () => {
      ipcRenderer.removeListener("navigate", listener);
    };
  },

  onScreenShareSources: (callback: (sources: any[]) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, sources: any[]) => callback(sources);
    ipcRenderer.on("screen-share-sources", listener);
    return () => {
      ipcRenderer.removeListener("screen-share-sources", listener);
    };
  },

  selectScreenShareSource: (sourceId: string | null) => {
    ipcRenderer.send("screen-share-selected", sourceId);
  },
});
