import type { Participant as LKParticipant } from "livekit-client";
import { Track } from "livekit-client";
import type { Room, Participant, User } from "../../types";
import Avatar from "../shared/Avatar";
import { getUserDisplayRole } from "../../utils/roleDisplay";
import { MicrophoneIcon, SpeakerXMarkIcon, VideoCameraIcon, ComputerDesktopIcon } from "@heroicons/react/24/outline";
import { useVoiceUiStore } from "../../stores/voiceUiStore";
import { useServerStore } from "../../stores/serverStore";

interface Props {
  participants: Participant[];
  room: Room;
  isConnectedRoom: boolean;
  localIdentity: string | undefined;
  speakingSet: Set<string>;
  usersByName: Map<string, User>;
  lkParticipants: LKParticipant[];
  onParticipantClick: (e: React.MouseEvent, participant: Participant, room: Room) => void;
}

export default function VoiceChannelParticipants({
  participants,
  room,
  isConnectedRoom,
  localIdentity,
  speakingSet,
  usersByName,
  lkParticipants,
  onParticipantClick,
}: Props) {
  const isOutputMuted = useVoiceUiStore((s) => s.isOutputMuted);
  const storeParticipants = useServerStore((s) => s.voiceParticipants.get(room.id));
  const visibleParticipants = participants.filter((p) => p.identity.trim() !== "");

  if (visibleParticipants.length === 0) return null;

  return (
    <div style={styles.participantList}>
      {visibleParticipants.map((p) => {
        const isSpeaking = isConnectedRoom && speakingSet.has(p.identity);
        const pUser = usersByName.get(p.identity);

        const lkParticipant = isConnectedRoom
          ? lkParticipants.find((lp) => lp.identity === p.identity)
          : undefined;

        let isMuted: boolean;
        let isCameraOn: boolean;
        let isScreenSharing: boolean;
        let isDeafened: boolean;

        if (lkParticipant) {
          const micTrack = lkParticipant.getTrackPublication(Track.Source.Microphone);
          const cameraTrack = lkParticipant.getTrackPublication(Track.Source.Camera);
          const screenShareTrack = lkParticipant.getTrackPublication(Track.Source.ScreenShare);
          isMuted = !micTrack || micTrack.isMuted;
          isCameraOn = !!cameraTrack && !cameraTrack.isMuted;
          isScreenSharing = !!screenShareTrack && !screenShareTrack.isMuted;
          // Local participant: use local store for instant feedback
          // Remote participant: use server store (broadcast via track status)
          if (p.identity === localIdentity) {
            isDeafened = isOutputMuted;
          } else {
            const storePart = storeParticipants?.find((sp) => sp.identity === p.identity);
            isDeafened = storePart?.isDeafened ?? false;
          }
        } else {
          isMuted = p.isMuted ?? true;
          isCameraOn = p.isCameraOn ?? false;
          isScreenSharing = p.isScreenSharing ?? false;
          isDeafened = p.isDeafened ?? false;
        }

        return (
          <button
            key={p.sid}
            style={styles.participantBtn}
            onClick={(e) => onParticipantClick(e, p, room)}
          >
            <span style={{
              ...styles.avatarWrap,
              boxShadow: isSpeaking ? "var(--state-speaking-ring)" : "none",
            }}>
              <Avatar user={pUser ?? { id: "", username: p.identity, createdAt: "" }} size={20} decorative />
            </span>
            <span style={{
              ...styles.participantName,
              ...(pUser ? (() => { const d = getUserDisplayRole(pUser); return d.color ? { color: d.color } : {}; })() : {}),
            }}>{p.identity}</span>
            <div style={styles.icons}>
              {isMuted && (
                <MicrophoneIcon style={{ width: 14, height: 14, color: "var(--danger)" }} />
              )}
              {isDeafened && (
                <SpeakerXMarkIcon style={{ width: 14, height: 14, color: "var(--danger)" }} />
              )}
              {isCameraOn && (
                <VideoCameraIcon style={{ width: 14, height: 14, color: "var(--success)" }} />
              )}
              {isScreenSharing && (
                <ComputerDesktopIcon style={{ width: 14, height: 14, color: "var(--success)" }} />
              )}
            </div>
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
    whiteSpace: "nowrap" as const,
  },
  icons: {
    display: "flex",
    alignItems: "center",
    gap: "var(--space-1)",
    flexShrink: 0,
  },
};
