import { useParticipantTracks } from "@livekit/components-react";
import type { Participant as LKParticipant } from "livekit-client";
import { Track } from "livekit-client";

interface Props {
  participant: LKParticipant;
}

export default function ParticipantTile({ participant }: Props) {
  const tracks = useParticipantTracks(
    [Track.Source.Microphone],
    participant.identity
  );
  const micTrack = tracks.find(
    (t) => t.source === Track.Source.Microphone
  );
  const isMuted = !micTrack || micTrack.publication.isMuted;
  const isSpeaking = participant.isSpeaking;

  return (
    <div style={{
      ...styles.tile,
      borderColor: isSpeaking ? "var(--success)" : "var(--border)",
    }}>
      <div style={styles.avatar}>
        {participant.identity.charAt(0).toUpperCase()}
      </div>
      <span style={styles.name}>{participant.identity}</span>
      <span style={styles.mic}>{isMuted ? "🔇" : "🎤"}</span>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  tile: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    padding: "10px 16px",
    borderRadius: 8,
    border: "2px solid var(--border)",
    background: "var(--bg-secondary)",
    transition: "border-color 0.2s",
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: "50%",
    background: "var(--accent)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontWeight: 700,
    fontSize: 16,
  },
  name: {
    flex: 1,
    fontSize: 14,
    fontWeight: 500,
  },
  mic: {
    fontSize: 18,
  },
};
