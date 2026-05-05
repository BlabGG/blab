import { createContext, useContext } from "react";
import { ConnectionState } from "livekit-client";

export const VoiceSessionActiveContext = createContext(false);
export const VoiceSessionConnectionStateContext = createContext<ConnectionState | null>(null);

export function useVoiceSessionActive() {
  return useContext(VoiceSessionActiveContext);
}

export function useVoiceSessionConnectionState() {
  return useContext(VoiceSessionConnectionStateContext);
}
