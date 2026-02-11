import { createContext, useContext, useState, useRef, useCallback } from "react";
import type { Room } from "../types";
import { getToken } from "../api/client";

interface VoiceState {
  voiceRoom: Room | null;
  token: string | null;
  wsUrl: string | null;
  connecting: boolean;
  error: string;
  joinVoice: (room: Room) => void;
  leaveVoice: () => void;
}

const VoiceContext = createContext<VoiceState | null>(null);

export function useVoice() {
  const ctx = useContext(VoiceContext);
  if (!ctx) throw new Error("useVoice must be used within VoiceProvider");
  return ctx;
}

export function VoiceProvider({ children }: { children: React.ReactNode }) {
  const [voiceRoom, setVoiceRoom] = useState<Room | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [wsUrl, setWsUrl] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState("");
  const requestId = useRef(0);

  const leaveVoice = useCallback(() => {
    requestId.current++;
    setVoiceRoom(null);
    setToken(null);
    setWsUrl(null);
    setConnecting(false);
    setError("");
  }, []);

  const joinVoice = useCallback((room: Room) => {
    const id = ++requestId.current;
    setVoiceRoom(room);
    setToken(null);
    setWsUrl(null);
    setConnecting(true);
    setError("");

    getToken(room.name)
      .then((data) => {
        if (requestId.current !== id) return;
        setToken(data.token);
        setWsUrl(data.wsUrl);
        setConnecting(false);
      })
      .catch(() => {
        if (requestId.current !== id) return;
        setError("Failed to get voice token");
        setConnecting(false);
      });
  }, []);

  return (
    <VoiceContext.Provider value={{ voiceRoom, token, wsUrl, connecting, error, joinVoice, leaveVoice }}>
      {children}
    </VoiceContext.Provider>
  );
}
