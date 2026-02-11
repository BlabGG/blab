import { useState } from "react";
import { useParticipantTracks } from "@livekit/components-react";
import type { Participant as LKParticipant } from "livekit-client";
import { Track, RemoteParticipant } from "livekit-client";

interface Props {
  participant: LKParticipant;
}

export default function ParticipantTile({ participant }: Props) {
  const [volume, setVolume] = useState(100);
  const tracks = useParticipantTracks(
    [Track.Source.Microphone],
    participant.identity
  );
  const micTrack = tracks.find(
    (t) => t.source === Track.Source.Microphone
  );
  const isMuted = !micTrack || micTrack.publication.isMuted;
  const isSpeaking = participant.isSpeaking;
  const isRemote = participant instanceof RemoteParticipant;

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = Number(e.target.value);
    setVolume(val);
    (participant as RemoteParticipant).setVolume(val / 100);
  };

  return (
    <div style={{
      ...styles.tile,
      borderColor: isSpeaking ? "var(--success)" : "var(--border)",
    }}>
      <div style={styles.row}>
        <div style={styles.avatar}>
          {participant.identity.charAt(0).toUpperCase()}
        </div>
        <span style={styles.name}>{participant.identity}</span>
        <span style={styles.mic}>{isMuted ? "🔇" : "🎤"}</span>
      </div>
      {isRemote && (
        <div style={styles.volumeRow}>
          <input
            type="range"
            className="volume-slider"
            min={0}
            max={100}
            value={volume}
            onChange={handleVolumeChange}
          />
          <span style={styles.volumeLabel}>{volume}%</span>
        </div>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  tile: {
    display: "flex",
    flexDirection: "column",
    gap: 8,
    padding: "10px 16px",
    borderRadius: 8,
    border: "2px solid var(--border)",
    background: "var(--bg-secondary)",
    transition: "border-color 0.2s",
  },
  row: {
    display: "flex",
    alignItems: "center",
    gap: 12,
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
  volumeRow: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    paddingLeft: 48,
  },
  volumeLabel: {
    fontSize: 12,
    color: "var(--text-secondary)",
    minWidth: 36,
    textAlign: "right" as const,
  },
};
