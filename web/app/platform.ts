export interface ElectronAPI {
  platform?: string;
  showNotification: (
    title: string,
    body: string,
    opts?: { tag?: string; url?: string },
  ) => Promise<{ ok: boolean; reason?: string }>;
  setBadgeCount: (count: number) => void;
  focusWindow: () => void;
  onDeepLink: (callback: (url: string) => void) => () => void;
  onNavigate: (callback: (url: string) => void) => () => void;
  onScreenShareSources?: (callback: (sources: any[]) => void) => () => void;
  selectScreenShareSource?: (sourceId: string | null) => void;
  windowControls?: {
    minimize: () => Promise<void>;
    toggleMaximize: () => Promise<void>;
    close: () => Promise<void>;
    getState: () => Promise<ElectronWindowState>;
    onStateChange: (callback: (state: ElectronWindowState) => void) => () => void;
  };
  updater?: {
    getState: () => Promise<ElectronUpdaterState>;
    installNow: () => Promise<ElectronUpdaterInstallResult>;
    onStateChange: (callback: (state: ElectronUpdaterState) => void) => () => void;
  };
}

export interface ElectronWindowState {
  isMaximized: boolean;
  isFocused: boolean;
}

export interface ElectronUpdaterState {
  available: boolean;
  version: string | null;
  downloaded: boolean;
  downloading: boolean;
  checking: boolean;
  error: string | null;
}

export type ElectronUpdaterInstallResult =
  | { ok: true }
  | { ok: false; error: string };

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}

export function getElectronPlatform() {
  if (typeof window === "undefined") return undefined;

  return window.electronAPI?.platform ?? document.documentElement.dataset.electronPlatform;
}

export function getIsElectron() {
  if (typeof window === "undefined") return false;

  return !!window.electronAPI || !!getElectronPlatform();
}

export const isElectron = getIsElectron();
export const electronPlatform = getElectronPlatform();
