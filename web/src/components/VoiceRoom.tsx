import { useState, useEffect } from "react";
import {
  LiveKitRoom,
  RoomAudioRenderer,
} from "@livekit/components-react";
import type { Room } from "../types";
import { getToken } from "../api/client";
import ParticipantList from "./ParticipantList";
import ControlBar from "./ControlBar";
import { UsersIcon } from "@heroicons/react/24/outline";
import { useMembersDrawer } from "./MembersDrawerContext";

interface Props {
  room: Room;
  onLeave: () => void;
}

export default function VoiceRoom({ room, onLeave }: Props) {
  const { toggle, wide } = useMembersDrawer();
  const [token, setToken] = useState<string | null>(null);
  const [wsUrl, setWsUrl] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let ignore = false;
    getToken(room.name)
      .then((data) => {
        if (!ignore) {
          setToken(data.token);
          setWsUrl(data.wsUrl);
        }
      })
      .catch(() => {
        if (!ignore) setError("Failed to get voice token");
      });
    return () => {
      ignore = true;
    };
  }, [room.name]);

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
      options={{ webAudioMix: true }}
      style={styles.room}
      onDisconnected={onLeave}
      onError={(err) => {
        console.error("[VoiceRoom] LiveKit error:", err);
        setError(`Voice connection error: ${err.message}`);
      }}
    >
      <div style={styles.header}>
        <span style={styles.icon}>{"\uD83D\uDD0A"}</span>
        <h2 style={styles.title}>{room.name}</h2>
        {!wide && (
          <button onClick={toggle} style={styles.membersBtn} aria-label="Toggle members">
            <UsersIcon style={{ width: 20, height: 20 }} />
          </button>
        )}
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
  membersBtn: {
    marginLeft: "auto",
    background: "none",
    border: "none",
    color: "var(--text-secondary)",
    cursor: "pointer",
    padding: 0,
    display: "flex",
    alignItems: "center",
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
