import { contextBridge, ipcRenderer } from "electron";

const platform = process.platform;

function markElectronPlatform() {
  if (typeof document === "undefined") return;
  if (!document.documentElement) return;

  document.documentElement.dataset.electronPlatform = platform;
}

markElectronPlatform();
window.addEventListener("DOMContentLoaded", markElectronPlatform);

type WindowState = {
  isMaximized: boolean;
  isFocused: boolean;
};

type UpdaterState = {
  available: boolean;
  version: string | null;
  downloaded: boolean;
  downloading: boolean;
  checking: boolean;
  error: string | null;
};

contextBridge.exposeInMainWorld("electronAPI", {
  platform,

  showNotification: (title: string, body: string, opts?: { tag?: string; url?: string }) => {
    return ipcRenderer.invoke("show-notification", title, body, opts) as Promise<{ ok: boolean; reason?: string }>;
  },

  setBadgeCount: (count: number) => {
    ipcRenderer.send("set-badge-count", count);
  },

  focusWindow: () => {
    ipcRenderer.send("focus-window");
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

  windowControls: {
    minimize: () => ipcRenderer.invoke("window:minimize"),
    toggleMaximize: () => ipcRenderer.invoke("window:toggle-maximize"),
    close: () => ipcRenderer.invoke("window:close"),
    getState: () => ipcRenderer.invoke("window:get-state") as Promise<WindowState>,
    onStateChange: (callback: (state: WindowState) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, state: WindowState) => callback(state);
      ipcRenderer.on("window-state-change", listener);
      return () => {
        ipcRenderer.removeListener("window-state-change", listener);
      };
    },
  },

  updater: {
    getState: () => ipcRenderer.invoke("updater:get-state") as Promise<UpdaterState>,
    installNow: () => ipcRenderer.invoke("updater:install-now") as Promise<{ ok: true } | { ok: false; error: string }>,
    onStateChange: (callback: (state: UpdaterState) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, state: UpdaterState) => callback(state);
      ipcRenderer.on("updater:state-change", listener);
      return () => {
        ipcRenderer.removeListener("updater:state-change", listener);
      };
    },
  },
});
