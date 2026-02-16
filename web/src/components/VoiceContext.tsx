import { createContext, useContext, useState, useRef, useCallback, useEffect } from "react";
import type { Room } from "../types";
import { getToken, voiceJoin, voiceLeave, _getActiveClient } from "../api/client";
import { logError } from "../utils/logger";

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
    const oldRoom = voiceRoomRef.current;
    if (oldRoom) {
      voiceLeave(oldRoom.id).catch((e) => logError("Voice.leave", e));
    }
    requestId.current++;
    voiceRoomRef.current = null;
    setVoiceRoom(null);
    setToken(null);
    setWsUrl(null);
    setConnecting(false);
    setError("");
  }, []);

  const joinVoice = useCallback((room: Room) => {
    const oldRoom = voiceRoomRef.current;
    if (oldRoom && oldRoom.id !== room.id) {
      voiceLeave(oldRoom.id).catch((e) => logError("Voice.leave", e));
    }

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
        voiceJoin(room.id).catch((e) => logError("Voice.join", e));
        setToken(data.token);
        // Derive wsUrl from the server URL the client used, not the server's
        // response, since the server may sit behind a proxy and return a URL
        // that doesn't match the client-facing host.
        const client = _getActiveClient();
        if (client) {
          const url = new URL(client.getServerUrl());
          setWsUrl(`${url.protocol === "https:" ? "wss:" : "ws:"}//${url.host}`);
        } else {
          setWsUrl(`${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}`);
        }
        setConnecting(false);
      })
      .catch((e) => {
        logError("Voice.getToken", e);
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

  // Notify server on tab close via sendBeacon
  useEffect(() => {
    const handler = () => {
      const room = voiceRoomRef.current;
      if (room) {
        const client = _getActiveClient();
        if (client) {
          const url = `${client.getServerUrl()}/api/rooms/${room.id}/voice-leave?token=${encodeURIComponent(client.getToken())}`;
          navigator.sendBeacon(url);
        } else {
          navigator.sendBeacon(`/api/rooms/${room.id}/voice-leave`);
        }
      }
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, []);

  return (
    <VoiceContext.Provider value={{ voiceRoom, token, wsUrl, connecting, error, joinVoice, leaveVoice, handleDisconnected }}>
      {children}
    </VoiceContext.Provider>
  );
}
