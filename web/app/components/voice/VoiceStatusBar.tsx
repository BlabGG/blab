import { useConnectionState, useLocalParticipant } from "@livekit/components-react";
import { ConnectionState } from "livekit-client";
import { MicrophoneIcon, SpeakerWaveIcon, SpeakerXMarkIcon, PhoneXMarkIcon, VideoCameraIcon, ComputerDesktopIcon } from "@heroicons/react/24/outline";
import { useVoiceStore } from "../../stores/voiceStore";
import { useVoiceUiStore } from "../../stores/voiceUiStore";

interface Props {
  onLeave: () => void | Promise<void>;
}

export default function VoiceStatusBar({ onLeave }: Props) {
  const connectionState = useConnectionState();
  const voiceRoom = useVoiceStore((s) => s.voiceRoom);
  const { localParticipant, isMicrophoneEnabled, isCameraEnabled, isScreenShareEnabled } = useLocalParticipant();
  const isOutputMuted = useVoiceUiStore((s) => s.isOutputMuted);
  const toggleOutputMuted = useVoiceUiStore((s) => s.toggleOutputMuted);

  if (connectionState !== ConnectionState.Connected || !voiceRoom) return null;

  const toggleMute = async () => {
    await localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled);
  };

  const handleToggleOutput = async () => {
    if (!isOutputMuted) {
      await localParticipant.setMicrophoneEnabled(false);
    }
    toggleOutputMuted();
  };

  const toggleCamera = async () => {
    await localParticipant.setCameraEnabled(!isCameraEnabled);
  };

  const toggleScreenShare = async () => {
    await localParticipant.setScreenShareEnabled(!isScreenShareEnabled);
  };

  return (
    <div style={styles.bar}>
      <div style={styles.info}>
        <span style={styles.dot} />
        <span style={styles.label}>Voice Connected</span>
      </div>
      <div style={styles.channelRow}>
        <span style={styles.channelName}>{voiceRoom.name}</span>
        <button className="ui-icon-btn" onClick={toggleMute} style={styles.iconBtn} title={isMicrophoneEnabled ? "Mute" : "Unmute"} aria-label={isMicrophoneEnabled ? "Mute microphone" : "Unmute microphone"}>
          {isMicrophoneEnabled ? (
            <MicrophoneIcon style={{ width: 16, height: 16, color: "var(--text-secondary)" }} />
          ) : (
            <MicrophoneIcon style={{ width: 16, height: 16, color: "var(--danger)" }} />
          )}
        </button>
        <button className="ui-icon-btn" onClick={handleToggleOutput} style={styles.iconBtn} title={isOutputMuted ? "Unmute output" : "Mute output"} aria-label={isOutputMuted ? "Unmute incoming audio" : "Mute incoming audio"}>
          {isOutputMuted ? (
            <SpeakerXMarkIcon style={{ width: 16, height: 16, color: "var(--danger)" }} />
          ) : (
            <SpeakerWaveIcon style={{ width: 16, height: 16, color: "var(--text-secondary)" }} />
          )}
        </button>
        <button className="ui-icon-btn" onClick={toggleCamera} style={styles.iconBtn} title={isCameraEnabled ? "Turn camera off" : "Turn camera on"} aria-label={isCameraEnabled ? "Turn camera off" : "Turn camera on"}>
          <VideoCameraIcon style={{ width: 16, height: 16, color: isCameraEnabled ? "var(--success)" : "var(--text-secondary)" }} />
        </button>
        <button className="ui-icon-btn" onClick={toggleScreenShare} style={styles.iconBtn} title={isScreenShareEnabled ? "Stop sharing" : "Share screen"} aria-label={isScreenShareEnabled ? "Stop screen sharing" : "Share screen"}>
          <ComputerDesktopIcon style={{ width: 16, height: 16, color: isScreenShareEnabled ? "var(--success)" : "var(--text-secondary)" }} />
        </button>
        <button className="ui-icon-btn" onClick={onLeave} style={styles.iconBtn} title="Leave voice" aria-label="Leave voice channel">
          <PhoneXMarkIcon style={{ width: 16, height: 16, color: "var(--danger)" }} />
        </button>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  bar: {
    padding: "var(--space-2) var(--space-3)",
    borderTop: "1px solid var(--border)",
    background: "var(--surface-1)",
    display: "flex",
    flexDirection: "column",
    gap: "var(--space-1)",
  },
  info: {
    display: "flex",
    alignItems: "center",
    gap: 6,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: "50%",
    background: "var(--success)",
    flexShrink: 0,
  },
  label: {
    fontSize: "var(--font-size-xs)",
    fontWeight: 700,
    color: "var(--success)",
  },
  channelRow: {
    display: "flex",
    alignItems: "center",
    gap: 6,
  },
  channelName: {
    flex: 1,
    fontSize: "var(--font-size-xs)",
    color: "var(--text-muted)",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  iconBtn: {
    background: "transparent",
    border: "1px solid transparent",
    padding: "var(--space-1)",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    borderRadius: "var(--radius-sm)",
    flexShrink: 0,
  },
};
