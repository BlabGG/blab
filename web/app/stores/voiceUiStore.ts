import { create } from "zustand";
import { persist } from "zustand/middleware";

interface VoiceUiState {
  isOutputMuted: boolean;
}

interface VoiceUiActions {
  setOutputMuted: (muted: boolean) => void;
  toggleOutputMuted: () => void;
}

export type VoiceUiStore = VoiceUiState & VoiceUiActions;

export const useVoiceUiStore = create<VoiceUiStore>()(
  persist(
    (set) => ({
      isOutputMuted: false,

      setOutputMuted: (muted) => set({ isOutputMuted: muted }),
      toggleOutputMuted: () => set((state) => ({ isOutputMuted: !state.isOutputMuted })),
    }),
    {
      name: "banter_voice_ui",
      partialize: (state) => ({ isOutputMuted: state.isOutputMuted }),
    },
  ),
);
