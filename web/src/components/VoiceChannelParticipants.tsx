import type { Room, Participant, User } from "../types";
import Avatar from "./Avatar";

interface Props {
  participants: Participant[];
  room: Room;
  isConnectedRoom: boolean;
  speakingSet: Set<string>;
  usersByName: Map<string, User>;
  onParticipantClick: (e: React.MouseEvent, participant: Participant, room: Room) => void;
}

export default function VoiceChannelParticipants({
  participants,
  room,
  isConnectedRoom,
  speakingSet,
  usersByName,
  onParticipantClick,
}: Props) {
  if (participants.length === 0) return null;

  return (
    <div style={styles.participantList}>
      {participants.map((p) => {
        const isSpeaking = isConnectedRoom && speakingSet.has(p.identity);
        const pUser = usersByName.get(p.identity);
        return (
          <button
            key={p.sid}
            style={styles.participantBtn}
            onClick={(e) => onParticipantClick(e, p, room)}
          >
            <span style={{
              ...styles.avatarWrap,
              boxShadow: isSpeaking ? "0 0 0 2.5px #60a5fa, 0 0 6px #3b82f6" : "none",
            }}>
              <Avatar user={pUser ?? { id: "", username: p.identity, createdAt: "" }} size={18} />
            </span>
            <span style={styles.participantName}>{p.identity}</span>
          </button>
        );
      })}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  participantList: {
    display: "flex",
    flexDirection: "column",
    paddingLeft: 36,
    gap: 2,
    padding: "4px 0 4px 36px",
  },
  participantBtn: {
    background: "none",
    border: "none",
    color: "var(--text-secondary)",
    fontSize: 12,
    padding: "4px 8px",
    textAlign: "left",
    cursor: "pointer",
    borderRadius: 4,
    display: "flex",
    alignItems: "center",
    gap: 6,
    overflow: "hidden",
  },
  avatarWrap: {
    borderRadius: "50%",
    flexShrink: 0,
    display: "flex",
    transition: "box-shadow 0.2s",
  },
  participantName: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap" as const,
  },
};
