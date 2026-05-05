import { createContext, useContext } from "react";

export const VoiceSessionActiveContext = createContext(false);

export function useVoiceSessionActive() {
  return useContext(VoiceSessionActiveContext);
}
