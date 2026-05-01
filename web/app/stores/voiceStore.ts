import { create } from "zustand";
import type { Room } from "../types";
import { logError } from "../utils/logger";

interface VoiceState {
  voiceRoom: Room | null;
  token: string | null;
  wsUrl: string | null;
  connecting: boolean;
  error: string;
}

interface VoiceActions {
  joinVoice: (room: Room, serverUrl: string | null, token: string | null) => void;
  leaveVoice: () => void;
  handleDisconnected: () => void;
}

export type VoiceStore = VoiceState & VoiceActions;

// Module-level ref for tab-close sendBeacon (can't use store in beforeunload reliably)
let voiceRoomRef: Room | null = null;
let activeServerUrl: string | null = null;
let activeToken: string | null = null;
let requestId = 0;

function defaultWsUrl(serverUrl: string | null) {
  if (serverUrl) {
    const url = new URL(serverUrl);
    return `${url.protocol === "https:" ? "wss:" : "ws:"}//${url.host}`;
  }
  return `${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}`;
}

export function browserLiveKitWsUrl(wsUrl: string | null | undefined, serverUrl: string | null) {
  const fallback = defaultWsUrl(serverUrl);
  if (!wsUrl) return fallback;

  try {
    const url = new URL(wsUrl);
    const path = url.pathname.replace(/\/+$/, "");
    if (path === "/rtc") {
      url.pathname = "";
      url.search = "";
      url.hash = "";
      return url.toString().replace(/\/$/, "");
    }
    return wsUrl;
  } catch {
    return fallback;
  }
}

// Register beforeunload handler once
if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", () => {
    const room = voiceRoomRef;
    if (!room) return;
    if (activeServerUrl && activeToken) {
      const url = `${activeServerUrl}/api/rooms/${room.id}/voice-leave?token=${encodeURIComponent(activeToken)}`;
      navigator.sendBeacon(url);
    } else {
      navigator.sendBeacon(`/api/rooms/${room.id}/voice-leave`);
    }
  });
}

async function apiRequest<T>(path: string, options?: RequestInit): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const base = activeServerUrl ? `${activeServerUrl}/api` : "/api";
  if (activeToken) headers.Authorization = `Bearer ${activeToken}`;

  const res = await fetch(`${base}${path}`, { ...options, headers });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`API error ${res.status}: ${body}`);
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

export const useVoiceStore = create<VoiceStore>()((set) => ({
  voiceRoom: null,
  token: null,
  wsUrl: null,
  connecting: false,
  error: "",

  joinVoice: (room, serverUrl, token) => {
    const oldRoom = voiceRoomRef;
    if (oldRoom && oldRoom.id !== room.id) {
      apiRequest(`/rooms/${oldRoom.id}/voice-leave`, { method: "POST" }).catch((e) =>
        logError("Voice.leave", e)
      );
    }

    const id = ++requestId;
    voiceRoomRef = room;
    activeServerUrl = serverUrl;
    activeToken = token;
    set({ voiceRoom: room, connecting: true, error: "" });

    apiRequest<{ token: string; wsUrl: string }>("/token", {
      method: "POST",
      body: JSON.stringify({ roomName: room.name }),
    })
      .then((data) => {
        if (requestId !== id) return;
        apiRequest(`/rooms/${room.id}/voice-join`, { method: "POST" }).catch((e) =>
          logError("Voice.join", e)
        );
        set({
          token: data.token,
          wsUrl: browserLiveKitWsUrl(data.wsUrl, serverUrl),
          connecting: false,
        });
      })
      .catch((e) => {
        logError("Voice.getToken", e);
        if (requestId !== id) return;
        voiceRoomRef = null;
        set({ voiceRoom: null, token: null, wsUrl: null, error: "Failed to get voice token", connecting: false });
      });
  },

  leaveVoice: () => {
    const oldRoom = voiceRoomRef;
    if (oldRoom) {
      apiRequest(`/rooms/${oldRoom.id}/voice-leave`, { method: "POST" }).catch((e) =>
        logError("Voice.leave", e)
      );
    }
    requestId++;
    voiceRoomRef = null;
    set({ voiceRoom: null, token: null, wsUrl: null, connecting: false, error: "" });
  },

  handleDisconnected: () => {
    if (voiceRoomRef) return; // transient disconnect during room switch
    useVoiceStore.getState().leaveVoice();
  },
}));
