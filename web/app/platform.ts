export interface ElectronAPI {
  showNotification: (title: string, body: string, opts?: { tag?: string; url?: string }) => void;
  setBadgeCount: (count: number) => void;
  focusWindow: () => void;
  onDeepLink: (callback: (url: string) => void) => () => void;
  onNavigate: (callback: (url: string) => void) => () => void;
  onScreenShareSources?: (callback: (sources: any[]) => void) => () => void;
  selectScreenShareSource?: (sourceId: string | null) => void;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}

export const isElectron = typeof window !== "undefined" && !!window.electronAPI;
