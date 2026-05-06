import { useParticipantTracks, useRoomContext } from "@livekit/components-react";
import type { Participant as LKParticipant } from "livekit-client";
import { Track } from "livekit-client";
import type { User } from "../../types";
import Avatar from "../shared/Avatar";
import { MicrophoneIcon, SpeakerXMarkIcon, VideoCameraIcon, ComputerDesktopIcon } from "@heroicons/react/24/outline";
import { useVoiceUiStore } from "../../stores/voiceUiStore";
import { useServerStore } from "../../stores/serverStore";
import { useVoiceStore } from "../../stores/voiceStore";

interface Props {
  participant: LKParticipant;
  user?: User;
}

export default function ParticipantTile({ participant, user }: Props) {
  const tracks = useParticipantTracks(
    [Track.Source.Microphone, Track.Source.Camera, Track.Source.ScreenShare],
    participant.identity
  );
  const lkRoom = useRoomContext();
  const voiceRoom = useVoiceStore((s) => s.voiceRoom);
  const isOutputMuted = useVoiceUiStore((s) => s.isOutputMuted);
  const storeParticipants = useServerStore((s) => voiceRoom ? s.voiceParticipants.get(voiceRoom.id) : undefined);

  const micTrack = tracks.find((t) => t.source === Track.Source.Microphone);
  const cameraTrack = tracks.find((t) => t.source === Track.Source.Camera);
  const screenShareTrack = tracks.find((t) => t.source === Track.Source.ScreenShare);
  const isMuted = !micTrack || micTrack.publication.isMuted;
  const isCameraOn = !!cameraTrack && !cameraTrack.publication.isMuted;
  const isScreenSharing = !!screenShareTrack && !screenShareTrack.publication.isMuted;
  const isSpeaking = participant.isSpeaking;

  const isLocal = participant.identity === lkRoom.localParticipant.identity;
  const isDeafened = isLocal
    ? isOutputMuted
    : (storeParticipants?.find((sp) => sp.identity === participant.identity)?.isDeafened ?? false);

  return (
    <div style={{
      ...styles.tile,
      borderColor: isSpeaking ? "var(--success)" : "var(--border)",
    }}>
      <div style={styles.row}>
        <Avatar user={user ?? { id: "", username: participant.identity, createdAt: "" }} size={36} decorative />
        <span style={styles.name}>{participant.identity}</span>
        <div style={styles.icons}>
          {isMuted && <MicrophoneIcon style={{ width: 18, height: 18, color: "var(--danger)" }} />}
          {isDeafened && <SpeakerXMarkIcon style={{ width: 18, height: 18, color: "var(--danger)" }} />}
          {isCameraOn && <VideoCameraIcon style={{ width: 18, height: 18, color: "var(--success)" }} />}
          {isScreenSharing && <ComputerDesktopIcon style={{ width: 18, height: 18, color: "var(--success)" }} />}
        </div>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  tile: { display: "flex", flexDirection: "column", padding: "var(--space-2) var(--space-4)", borderRadius: "var(--radius-md)", border: "2px solid var(--border)", background: "var(--surface-1)", transition: "border-color var(--motion-normal) var(--ease-standard)" },
  row: { display: "flex", alignItems: "center", gap: "var(--space-3)" },
  name: { flex: 1, fontSize: "var(--font-size-md)", fontWeight: 600, color: "var(--text-normal)" },
  icons: { display: "flex", alignItems: "center", gap: "var(--space-2)" },
};
