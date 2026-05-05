import type { Room } from "../../types";
import { useVoiceStore } from "../../stores/voiceStore";
import {
  useVoiceSessionActive,
  useVoiceSessionConnectionState,
} from "./VoiceSessionContext";
import { ConnectionState } from "livekit-client";
import ParticipantList from "./ParticipantList";
import ControlBar from "./ControlBar";
import RoomHeader from "../shared/RoomHeader";
import { primaryButton } from "../../styles/shared";

interface Props {
  room: Room;
  onLeave: () => void | Promise<void>;
}

export default function VoiceRoomView({ room, onLeave }: Props) {
  const voiceRoom = useVoiceStore((s) => s.voiceRoom);
  const voiceToken = useVoiceStore((s) => s.token);
  const voiceWsUrl = useVoiceStore((s) => s.wsUrl);
  const connecting = useVoiceStore((s) => s.connecting);
  const error = useVoiceStore((s) => s.error);
  const isVoiceSessionActive = useVoiceSessionActive();
  const connectionState = useVoiceSessionConnectionState();
  const hasActiveVoiceContext =
    isVoiceSessionActive &&
    connectionState === ConnectionState.Connected &&
    voiceRoom?.id === room.id &&
    Boolean(voiceToken && voiceWsUrl);

  if (error) {
    return (
      <div style={styles.center}>
        <p style={{ color: "var(--danger)" }}>{error}</p>
        <button onClick={onLeave} style={styles.leaveBtn}>Back</button>
      </div>
    );
  }

  if (connecting || !hasActiveVoiceContext) {
    return (
      <div style={styles.center}>
        <p>Connecting to voice...</p>
      </div>
    );
  }

  return (
    <div style={styles.room}>
      <RoomHeader showMembersToggle>
        <span style={styles.icon}>{"\uD83D\uDD0A"}</span>
        <h2 style={styles.title}>{room.name}</h2>
      </RoomHeader>
      <ParticipantList />
      <ControlBar onLeave={onLeave} />
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  room: { display: "flex", flexDirection: "column", height: "100%" },
  icon: { color: "var(--text-muted)", fontSize: "var(--font-size-md)", display: "inline-flex", alignItems: "center" },
  title: { fontSize: "var(--font-size-lg)", fontWeight: 650, color: "var(--text-strong)" },
  center: { display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "100%", gap: "var(--space-4)" },
  leaveBtn: { ...primaryButton, padding: "var(--space-2) var(--space-5)" },
};
