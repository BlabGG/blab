import type { Participant as LKParticipant } from "livekit-client";
import { Track } from "livekit-client";
import type { Room, Participant, User } from "../types";
import Avatar from "./Avatar";
import { getUserDisplayRole } from "../utils/roleDisplay";
import { SpeakerXMarkIcon, VideoCameraIcon, ComputerDesktopIcon } from "@heroicons/react/24/outline";

interface Props {
  participants: Participant[];
  room: Room;
  isConnectedRoom: boolean;
  speakingSet: Set<string>;
  usersByName: Map<string, User>;
  lkParticipants: LKParticipant[];
  onParticipantClick: (e: React.MouseEvent, participant: Participant, room: Room) => void;
}

export default function VoiceChannelParticipants({
  participants,
  room,
  isConnectedRoom,
  speakingSet,
  usersByName,
  lkParticipants,
  onParticipantClick,
}: Props) {
  if (participants.length === 0) return null;

  return (
    <div style={styles.participantList}>
      {participants.map((p) => {
        const isSpeaking = isConnectedRoom && speakingSet.has(p.identity);
        const pUser = usersByName.get(p.identity);

        // Get LiveKit participant for track status
        const lkParticipant = isConnectedRoom
          ? lkParticipants.find((lp) => lp.identity === p.identity)
          : undefined;

        // For connected room: use real-time LiveKit client data
        // For non-connected rooms: use API + WebSocket data from Participant object
        let isMuted: boolean;
        let isCameraOn: boolean;
        let isScreenSharing: boolean;

        if (lkParticipant) {
          const micTrack = lkParticipant.getTrackPublication(Track.Source.Microphone);
          const cameraTrack = lkParticipant.getTrackPublication(Track.Source.Camera);
          const screenShareTrack = lkParticipant.getTrackPublication(Track.Source.ScreenShare);
          isMuted = !micTrack || micTrack.isMuted;
          isCameraOn = !!cameraTrack && !cameraTrack.isMuted;
          isScreenSharing = !!screenShareTrack && !screenShareTrack.isMuted;
        } else {
          isMuted = p.isMuted ?? true;
          isCameraOn = p.isCameraOn ?? false;
          isScreenSharing = p.isScreenSharing ?? false;
        }

        return (
          <button
            key={p.sid}
            style={styles.participantBtn}
            onClick={(e) => onParticipantClick(e, p, room)}
          >
            <span style={{
              ...styles.avatarWrap,
              boxShadow: isSpeaking ? "0 0 0 2px rgba(109, 94, 252, 0.55), 0 0 10px rgba(109, 94, 252, 0.35)" : "none",
            }}>
              <Avatar user={pUser ?? { id: "", username: p.identity, createdAt: "" }} size={18} />
            </span>
            <span style={{
              ...styles.participantName,
              ...(pUser ? (() => { const d = getUserDisplayRole(pUser); return d.color ? { color: d.color } : {}; })() : {}),
            }}>{p.identity}</span>
            <div style={styles.icons}>
              {isMuted && (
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
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap" as const,
  },
  icons: {
    display: "flex",
    alignItems: "center",
    gap: 4,
    flexShrink: 0,
  },
};
