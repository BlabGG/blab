import { ComputerDesktopIcon, MicrophoneIcon, SpeakerXMarkIcon, VideoCameraIcon } from "@heroicons/react/24/outline";
import type { Participant, Room, User } from "../../types";
import Avatar from "../shared/Avatar";
import { getUserDisplayRole } from "../../utils/roleDisplay";

interface Props {
  participants: Participant[];
  room: Room;
  speakingSet?: Set<string>;
  usersByName: Map<string, User>;
  onParticipantClick?: (e: React.MouseEvent, participant: Participant, room: Room) => void;
}

export default function VoicePresenceList({
  participants,
  room,
  speakingSet,
  usersByName,
  onParticipantClick,
}: Props) {
  if (participants.length === 0) return null;

  return (
    <div style={styles.participantList}>
      {participants.map((participant) => {
        const user = usersByName.get(participant.identity);
        const displayRole = user ? getUserDisplayRole(user) : {};
        const content = (
          <>
            <span
              style={{
                ...styles.avatarWrap,
                boxShadow: speakingSet?.has(participant.identity) ? "var(--state-speaking-ring)" : "none",
              }}
            >
              <Avatar user={user ?? { id: "", username: participant.identity, createdAt: "" }} size={20} decorative />
            </span>
            <span style={{ ...styles.participantName, ...(displayRole.color ? { color: displayRole.color } : {}) }}>
              {participant.identity}
            </span>
            <div style={styles.icons}>
              {(participant.isMuted ?? true) && (
                <MicrophoneIcon style={{ width: 14, height: 14, color: "var(--danger)" }} />
              )}
              {participant.isDeafened && (
                <SpeakerXMarkIcon style={{ width: 14, height: 14, color: "var(--danger)" }} />
              )}
              {participant.isCameraOn && (
                <VideoCameraIcon style={{ width: 14, height: 14, color: "var(--success)" }} />
              )}
              {participant.isScreenSharing && (
                <ComputerDesktopIcon style={{ width: 14, height: 14, color: "var(--success)" }} />
              )}
            </div>
          </>
        );

        if (onParticipantClick) {
          return (
            <button
              key={participant.sid}
              style={styles.participantBtn}
              onClick={(event) => onParticipantClick(event, participant, room)}
            >
              {content}
            </button>
          );
        }

        return (
          <div key={participant.sid} style={styles.participantRow}>
            {content}
          </div>
        );
      })}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  participantList: {
    display: "flex",
    flexDirection: "column",
    gap: "2px",
    padding: "var(--space-1) 0 var(--space-1) 36px",
  },
  participantBtn: {
    background: "none",
    border: "none",
    color: "var(--text-secondary)",
    fontSize: "var(--font-size-sm)",
    padding: "6px var(--space-2)",
    textAlign: "left",
    cursor: "pointer",
    borderRadius: "var(--radius-sm)",
    display: "flex",
    alignItems: "center",
    gap: "var(--space-2)",
    overflow: "hidden",
  },
  participantRow: {
    color: "var(--text-secondary)",
    fontSize: "var(--font-size-sm)",
    padding: "6px var(--space-2)",
    borderRadius: "var(--radius-sm)",
    display: "flex",
    alignItems: "center",
    gap: "var(--space-2)",
    overflow: "hidden",
  },
  avatarWrap: {
    borderRadius: "50%",
    flexShrink: 0,
    display: "flex",
    transition: "box-shadow var(--motion-normal) var(--ease-standard)",
  },
  participantName: {
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  icons: {
    display: "flex",
    alignItems: "center",
    gap: "var(--space-1)",
    flexShrink: 0,
  },
};
