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
  handleDisconnected: () => void;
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
  const voiceRoomRef = useRef<Room | null>(null);

  const leaveVoice = useCallback(() => {
    requestId.current++;
    voiceRoomRef.current = null;
    setVoiceRoom(null);
    setToken(null);
    setWsUrl(null);
    setConnecting(false);
    setError("");
  }, []);

  const joinVoice = useCallback((room: Room) => {
    const id = ++requestId.current;
    voiceRoomRef.current = room;
    setVoiceRoom(room);
    // Keep current token/wsUrl so LiveKit stays connected to the old room
    // until the new token arrives. This avoids an intermediate disconnected
    // state (token=null) that causes LiveKit's effect cleanup to abort the
    // new connection attempt.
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
        voiceRoomRef.current = null;
        setVoiceRoom(null);
        setToken(null);
        setWsUrl(null);
        setError("Failed to get voice token");
        setConnecting(false);
      });
  }, []);

  // Called when LiveKit fires onDisconnected. During a room switch, the old
  // room tears down and fires this. If the user still intends to be in a
  // voice room (voiceRoomRef is set), this is an expected transient disconnect
  // and the new connection will take over.
  const handleDisconnected = useCallback(() => {
    if (voiceRoomRef.current) return;
    leaveVoice();
  }, [leaveVoice]);

  return (
    <VoiceContext.Provider value={{ voiceRoom, token, wsUrl, connecting, error, joinVoice, leaveVoice, handleDisconnected }}>
      {children}
    </VoiceContext.Provider>
  );
}
