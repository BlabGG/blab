import { useLocalParticipant } from "@livekit/components-react";

interface Props {
  onLeave: () => void;
}

export default function ControlBar({ onLeave }: Props) {
  const { localParticipant, isMicrophoneEnabled } = useLocalParticipant();

  const toggleMute = async () => {
    await localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled);
  };

  return (
    <div style={styles.bar}>
      <button onClick={toggleMute} style={{
        ...styles.button,
        background: isMicrophoneEnabled ? "var(--bg-tertiary)" : "var(--danger)",
      }}>
        {isMicrophoneEnabled ? "🎤 Mute" : "🔇 Unmute"}
      </button>
      <button onClick={onLeave} style={{ ...styles.button, background: "var(--danger)" }}>
        Leave
      </button>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  bar: {
    display: "flex",
    gap: 12,
    padding: 16,
    borderTop: "1px solid var(--border)",
    justifyContent: "center",
  },
  button: {
    color: "white",
    padding: "10px 24px",
    fontSize: 14,
    fontWeight: 500,
  },
};
