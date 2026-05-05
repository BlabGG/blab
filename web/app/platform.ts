export interface ElectronAPI {
  platform?: string;
  showNotification: (title: string, body: string, opts?: { tag?: string; url?: string }) => void;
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
}

export interface ElectronWindowState {
  isMaximized: boolean;
  isFocused: boolean;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}

export const isElectron = typeof window !== "undefined" && !!window.electronAPI;
export const electronPlatform = typeof window !== "undefined" ? window.electronAPI?.platform : undefined;
