import { useEffect, useRef } from "react";
import { useParticipants } from "@livekit/components-react";
import { RemoteParticipant } from "livekit-client";
import type { Room, Participant, User } from "../../types";
import { useVoiceStore } from "../../stores/voiceStore";
import { useVoiceUiStore } from "../../stores/voiceUiStore";
import Avatar from "../shared/Avatar";

interface Props {
  participant: Participant;
  room: Room;
  x: number;
  y: number;
  users: User[];
  volume: number;
  onVolumeChange: (identity: string, volume: number) => void;
  onClose: () => void;
}

export default function ParticipantPopover({
  participant,
  room,
  x,
  y,
  users,
  volume,
  onVolumeChange,
  onClose,
}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const voiceRoom = useVoiceStore((s) => s.voiceRoom);
  const isOutputMuted = useVoiceUiStore((s) => s.isOutputMuted);
  const lkParticipants = useParticipants();

  const isConnectedRoom = voiceRoom?.id === room.id;
  const remotePart = isConnectedRoom
    ? lkParticipants.find(
        (p) => p.identity === participant.identity && p instanceof RemoteParticipant,
      ) as RemoteParticipant | undefined
    : undefined;
  const isLocal = isConnectedRoom
    ? lkParticipants.some(
        (p) => p.identity === participant.identity && !(p instanceof RemoteParticipant),
      )
    : false;

  const user = users.find((u) => u.username === participant.identity);

  useEffect(() => {
    const handle = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    document.addEventListener("mousedown", handle);
    return () => document.removeEventListener("mousedown", handle);
  }, [onClose]);

  const cardW = 220;
  const cardH = 140;
  const left = Math.min(x, window.innerWidth - cardW - 8);
  const top = Math.min(y, window.innerHeight - cardH - 8);

  const handleVolume = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = Number(e.target.value);
    onVolumeChange(participant.identity, val);
    if (!isOutputMuted) remotePart?.setVolume(val / 100);
  };

  return (
    <div ref={ref} style={{ ...styles.card, left, top }}>
      <div style={styles.header}>
        <Avatar
          user={user ?? { id: "", username: participant.identity, createdAt: "" }}
          size={36}
          decorative
        />
        <span style={styles.name}>{participant.identity}</span>
      </div>
      {isLocal ? (
        <p style={styles.hint}>This is you</p>
      ) : remotePart ? (
        <div style={styles.volumeRow}>
          <input
            type="range"
            className="volume-slider"
            min={0}
            max={200}
            value={volume}
            onChange={handleVolume}
            aria-label={`Volume for ${participant.identity}`}
          />
          <span style={styles.volumeLabel}>{volume}%</span>
        </div>
      ) : (
        <p style={styles.hint}>
          {isConnectedRoom
            ? "Participant not found"
            : "Join this channel to adjust volume"}
        </p>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  card: {
    position: "fixed",
    zIndex: 200,
    width: 220,
    background: "var(--surface-overlay)",
    border: "1px solid var(--border-strong)",
    borderRadius: "var(--radius-md)",
    padding: "var(--space-3)",
    display: "flex",
    flexDirection: "column",
    gap: "10px",
    boxShadow: "var(--shadow-popover)",
  },
  header: {
    display: "flex",
    alignItems: "center",
    gap: 10,
  },
  name: {
    fontSize: "var(--font-size-md)",
    fontWeight: 600,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  volumeRow: {
    display: "flex",
    alignItems: "center",
    gap: "var(--space-2)",
  },
  volumeLabel: {
    fontSize: "var(--font-size-xs)",
    color: "var(--text-secondary)",
    minWidth: 36,
    textAlign: "right" as const,
  },
  hint: {
    fontSize: "var(--font-size-xs)",
    color: "var(--text-secondary)",
    margin: 0,
  },
};
