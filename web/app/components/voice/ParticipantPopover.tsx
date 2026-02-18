import { useEffect, useRef } from "react";
import { useParticipants } from "@livekit/components-react";
import { RemoteParticipant } from "livekit-client";
import type { Room, Participant, User } from "../../types";
import { useVoiceStore } from "../../stores/voiceStore";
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
    remotePart?.setVolume(val / 100);
  };

  return (
    <div ref={ref} style={{ ...styles.card, left, top }}>
      <div style={styles.header}>
        <Avatar
          user={user ?? { id: "", username: participant.identity, createdAt: "" }}
          size={36}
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
    background: "var(--bg-secondary)",
    border: "1px solid var(--border)",
    borderRadius: 8,
    padding: 12,
    display: "flex",
    flexDirection: "column",
    gap: 10,
    boxShadow: "0 4px 16px rgba(0,0,0,0.3)",
  },
  header: {
    display: "flex",
    alignItems: "center",
    gap: 10,
  },
  name: {
    fontSize: 14,
    fontWeight: 600,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  volumeRow: {
    display: "flex",
    alignItems: "center",
    gap: 8,
  },
  volumeLabel: {
    fontSize: 12,
    color: "var(--text-secondary)",
    minWidth: 36,
    textAlign: "right" as const,
  },
  hint: {
    fontSize: 12,
    color: "var(--text-secondary)",
    margin: 0,
  },
};
