import { create } from "zustand";
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware";

interface VoiceUiState {
  isOutputMuted: boolean;
}

interface VoiceUiActions {
  setOutputMuted: (muted: boolean) => void;
  toggleOutputMuted: () => void;
}

export type VoiceUiStore = VoiceUiState & VoiceUiActions;

const memoryStorage = new Map<string, string>();

const fallbackStorage: StateStorage = {
  getItem: (name) => memoryStorage.get(name) ?? null,
  setItem: (name, value) => {
    memoryStorage.set(name, value);
  },
  removeItem: (name) => {
    memoryStorage.delete(name);
  },
};

function getStorage(): StateStorage {
  try {
    const storage = typeof document !== "undefined" ? document.defaultView?.localStorage : undefined;
    if (
      storage &&
      typeof storage.getItem === "function" &&
      typeof storage.setItem === "function" &&
      typeof storage.removeItem === "function"
    ) {
      return storage;
    }
  } catch {
    // Fall through to in-memory storage when browser persistence is unavailable.
  }

  return fallbackStorage;
}

export const useVoiceUiStore = create<VoiceUiStore>()(
  persist(
    (set) => ({
      isOutputMuted: false,

      setOutputMuted: (muted) => set({ isOutputMuted: muted }),
      toggleOutputMuted: () => set((state) => ({ isOutputMuted: !state.isOutputMuted })),
    }),
    {
      name: "blab_voice_ui",
      storage: createJSONStorage(getStorage),
      partialize: (state) => ({ isOutputMuted: state.isOutputMuted }),
    },
  ),
);
