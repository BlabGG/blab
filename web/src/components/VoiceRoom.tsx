import { useState, useEffect, useCallback } from "react";
import {
  LiveKitRoom,
  RoomAudioRenderer,
  useRoomContext,
} from "@livekit/components-react";
import { RoomEvent } from "livekit-client";
import type { Room } from "../types";
import { getToken } from "../api/client";
import ParticipantList from "./ParticipantList";
import ControlBar from "./ControlBar";

interface Props {
  room: Room;
  username: string;
  onLeave: () => void;
}

function AutoMicEnabler() {
  const room = useRoomContext();
  useEffect(() => {
    const enable = () => {
      room.localParticipant.setMicrophoneEnabled(true);
    };
    if (room.state === "connected") {
      enable();
    } else {
      room.on(RoomEvent.Connected, enable);
      return () => {
        room.off(RoomEvent.Connected, enable);
      };
    }
  }, [room]);
  return null;
}

export default function VoiceRoom({ room, username, onLeave }: Props) {
  const [token, setToken] = useState<string | null>(null);
  const [wsUrl, setWsUrl] = useState<string | null>(null);
  const [error, setError] = useState("");

  const fetchToken = useCallback(async () => {
    try {
      const data = await getToken(room.name, username);
      setToken(data.token);
      setWsUrl(data.wsUrl);
    } catch {
      setError("Failed to get voice token");
    }
  }, [room.name, username]);

  useEffect(() => {
    fetchToken();
  }, [fetchToken]);

  if (error) {
    return (
      <div style={styles.center}>
        <p style={{ color: "var(--danger)" }}>{error}</p>
        <button onClick={onLeave} style={styles.leaveBtn}>Back</button>
      </div>
    );
  }

  if (!token || !wsUrl) {
    return (
      <div style={styles.center}>
        <p>Connecting to voice...</p>
      </div>
    );
  }

  return (
    <LiveKitRoom
      serverUrl={wsUrl}
      token={token}
      connect={true}
      audio={true}
      video={false}
      style={styles.room}
      onDisconnected={onLeave}
    >
      <AutoMicEnabler />
      <div style={styles.header}>
        <span style={styles.icon}>#</span>
        <h2 style={styles.title}>{room.name}</h2>
      </div>
      <ParticipantList />
      <RoomAudioRenderer />
      <ControlBar onLeave={onLeave} />
    </LiveKitRoom>
  );
}

const styles: Record<string, React.CSSProperties> = {
  room: {
    display: "flex",
    flexDirection: "column",
    height: "100%",
  },
  header: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "16px 24px",
    borderBottom: "1px solid var(--border)",
  },
  icon: {
    color: "var(--text-secondary)",
    fontSize: 20,
    fontWeight: 700,
  },
  title: {
    fontSize: 18,
    fontWeight: 600,
  },
  center: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    height: "100%",
    gap: 16,
  },
  leaveBtn: {
    background: "var(--accent)",
    color: "white",
    padding: "8px 20px",
  },
};
