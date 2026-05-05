import { useState, useRef, useEffect, useCallback } from "react";
import { useLocalParticipant } from "@livekit/components-react";
import { VideoPresets, ScreenSharePresets, Track, type VideoPreset, type LocalVideoTrack } from "livekit-client";
import { VideoCameraIcon, VideoCameraSlashIcon, ChevronUpIcon, ComputerDesktopIcon, SpeakerXMarkIcon, SpeakerWaveIcon, MicrophoneIcon, PhoneXMarkIcon } from "@heroicons/react/24/outline";
import { useVoiceUiStore } from "../../stores/voiceUiStore";
import { CAMERA_ORIENTATION_ATTRIBUTE, localCameraOrientation } from "../../utils/videoOrientation";
import { logError } from "../../utils/logger";

const qualityOptions: { label: string; preset: VideoPreset }[] = [
  { label: "360p", preset: VideoPresets.h360 },
  { label: "540p", preset: VideoPresets.h540 },
  { label: "720p", preset: VideoPresets.h720 },
  { label: "1080p", preset: VideoPresets.h1080 },
];

const DEFAULT_QUALITY = "720p";

const screenShareQualityOptions: { label: string; preset: VideoPreset }[] = [
  { label: "720p", preset: ScreenSharePresets.h720fps15 },
  { label: "1080p", preset: ScreenSharePresets.h1080fps15 },
];

const DEFAULT_SCREEN_SHARE_QUALITY = "1080p";

interface Props {
  onLeave: () => void | Promise<void>;
}

export default function ControlBar({ onLeave }: Props) {
  const { localParticipant, isMicrophoneEnabled, isCameraEnabled, isScreenShareEnabled } = useLocalParticipant();
  const isOutputMuted = useVoiceUiStore((s) => s.isOutputMuted);
  const toggleOutputMuted = useVoiceUiStore((s) => s.toggleOutputMuted);
  const [quality, setQuality] = useState(DEFAULT_QUALITY);
  const [showQualityMenu, setShowQualityMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const [screenShareQuality, setScreenShareQuality] = useState(DEFAULT_SCREEN_SHARE_QUALITY);
  const [showScreenShareQualityMenu, setShowScreenShareQualityMenu] = useState(false);
  const screenShareMenuRef = useRef<HTMLDivElement>(null);

  const selectedPreset = qualityOptions.find((o) => o.label === quality)!.preset;
  const selectedScreenSharePreset = screenShareQualityOptions.find((o) => o.label === screenShareQuality)!.preset;

  const publishCameraOrientation = useCallback(async () => {
    const camPub = localParticipant.getTrackPublication(Track.Source.Camera);
    const track = camPub?.track as LocalVideoTrack | undefined;
    try {
      await localParticipant.setAttributes({
        [CAMERA_ORIENTATION_ATTRIBUTE]: localCameraOrientation(track),
      });
    } catch (error) {
      logError("CameraOrientation.publish", error);
    }
  }, [localParticipant]);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setShowQualityMenu(false);
      if (screenShareMenuRef.current && !screenShareMenuRef.current.contains(e.target as Node)) setShowScreenShareQualityMenu(false);
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  const toggleMute = async () => { await localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled); };
  const handleToggleOutput = async () => {
    if (!isOutputMuted) {
      await localParticipant.setMicrophoneEnabled(false);
    }
    toggleOutputMuted();
  };
  const toggleCamera = async () => {
    const nextEnabled = !isCameraEnabled;
    await localParticipant.setCameraEnabled(nextEnabled, { resolution: selectedPreset.resolution }, { videoEncoding: selectedPreset.encoding });
    if (nextEnabled) await publishCameraOrientation();
  };
  const toggleScreenShare = async () => {
    await localParticipant.setScreenShareEnabled(!isScreenShareEnabled, { resolution: selectedScreenSharePreset.resolution }, { videoEncoding: selectedScreenSharePreset.encoding });
  };

  const changeQuality = async (label: string) => {
    setQuality(label);
    setShowQualityMenu(false);
    const preset = qualityOptions.find((o) => o.label === label)!.preset;
    if (isCameraEnabled) {
      const camPub = localParticipant.getTrackPublication(Track.Source.Camera);
      const track = camPub?.track as LocalVideoTrack | undefined;
      if (track) {
        await track.restartTrack({ resolution: preset.resolution });
        await publishCameraOrientation();
      }
    }
  };

  useEffect(() => {
    if (!isCameraEnabled) return;

    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedulePublish = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        publishCameraOrientation().catch(() => {});
      }, 250);
    };

    schedulePublish();
    window.addEventListener("resize", schedulePublish);
    window.addEventListener("orientationchange", schedulePublish);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener("resize", schedulePublish);
      window.removeEventListener("orientationchange", schedulePublish);
    };
  }, [isCameraEnabled, publishCameraOrientation]);

  return (
    <div style={styles.bar}>
      <button
        onClick={toggleMute}
        style={{ ...styles.iconButton, background: isMicrophoneEnabled ? "var(--surface-2)" : "var(--danger)" }}
        title={isMicrophoneEnabled ? "Mute microphone" : "Unmute microphone"}
        aria-label={isMicrophoneEnabled ? "Mute microphone" : "Unmute microphone"}
      >
        {isMicrophoneEnabled
          ? <MicrophoneIcon style={{ width: 20, height: 20 }} />
          : <MicrophoneIcon style={{ width: 20, height: 20 }} />}
      </button>
      <button
        onClick={handleToggleOutput}
        style={{ ...styles.iconButton, background: isOutputMuted ? "var(--danger)" : "var(--surface-2)" }}
        title={isOutputMuted ? "Unmute output" : "Mute output"}
        aria-label={isOutputMuted ? "Unmute incoming audio" : "Mute incoming audio"}
      >
        {isOutputMuted
          ? <SpeakerXMarkIcon style={{ width: 20, height: 20 }} />
          : <SpeakerWaveIcon style={{ width: 20, height: 20 }} />}
      </button>
      <div style={styles.cameraGroup}>
        <button
          onClick={toggleCamera}
          style={{ ...styles.iconButton, ...styles.splitLeftButton, background: isCameraEnabled ? "var(--success)" : "var(--surface-2)" }}
          title={isCameraEnabled ? "Turn camera off" : "Turn camera on"}
          aria-label={isCameraEnabled ? "Turn camera off" : "Turn camera on"}
        >
          {isCameraEnabled
            ? <VideoCameraIcon style={{ width: 20, height: 20 }} />
            : <VideoCameraSlashIcon style={{ width: 20, height: 20 }} />}
        </button>
        <div style={styles.qualityWrapper} ref={menuRef}>
          <button onClick={() => setShowQualityMenu((v) => !v)} style={styles.qualityToggle} title="Video quality" aria-label="Video quality">
            <span style={styles.qualityLabel}>{quality}</span>
            <ChevronUpIcon style={{ width: 16, height: 16, transition: "transform var(--motion-fast) var(--ease-standard)", transform: showQualityMenu ? "rotate(0deg)" : "rotate(180deg)" }} />
          </button>
          {showQualityMenu && (
            <div style={styles.qualityMenu}>
              {qualityOptions.map((o) => (
                <button key={o.label} onClick={() => changeQuality(o.label)} style={{ ...styles.menuItem, background: o.label === quality ? "var(--bg-tertiary)" : "transparent" }}>{o.label}</button>
              ))}
            </div>
          )}
        </div>
      </div>
      <div style={styles.cameraGroup}>
        <button
          onClick={toggleScreenShare}
          style={{ ...styles.iconButton, ...styles.splitLeftButton, background: isScreenShareEnabled ? "var(--success)" : "var(--surface-2)" }}
          title={isScreenShareEnabled ? "Stop sharing" : "Share screen"}
          aria-label={isScreenShareEnabled ? "Stop screen sharing" : "Share screen"}
        >
          <ComputerDesktopIcon style={{ width: 20, height: 20 }} />
        </button>
        <div style={styles.qualityWrapper} ref={screenShareMenuRef}>
          <button onClick={() => setShowScreenShareQualityMenu((v) => !v)} style={{ ...styles.qualityToggle, background: isScreenShareEnabled ? "var(--success)" : "var(--surface-2)" }} title="Screen share quality" aria-label="Screen share quality">
            <span style={styles.qualityLabel}>{screenShareQuality}</span>
            <ChevronUpIcon style={{ width: 16, height: 16, transition: "transform var(--motion-fast) var(--ease-standard)", transform: showScreenShareQualityMenu ? "rotate(0deg)" : "rotate(180deg)" }} />
          </button>
          {showScreenShareQualityMenu && (
            <div style={styles.qualityMenu}>
              {screenShareQualityOptions.map((o) => (
                <button key={o.label} onClick={() => { setScreenShareQuality(o.label); setShowScreenShareQualityMenu(false); }} style={{ ...styles.menuItem, background: o.label === screenShareQuality ? "var(--bg-tertiary)" : "transparent" }}>{o.label}</button>
              ))}
            </div>
          )}
        </div>
      </div>
      <button onClick={onLeave} style={{ ...styles.iconButton, background: "var(--danger)" }} title="Leave voice" aria-label="Leave voice channel">
        <PhoneXMarkIcon style={{ width: 20, height: 20 }} />
      </button>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  bar: { display: "flex", gap: "var(--space-2)", flexWrap: "nowrap", width: "100%", boxSizing: "border-box", padding: "var(--space-3)", borderTop: "1px solid var(--border)", background: "var(--surface-0)", justifyContent: "center", alignItems: "center", position: "relative", zIndex: 20 },
  iconButton: {
    color: "var(--text-strong)",
    width: 52,
    height: 52,
    border: "1px solid var(--border-strong)",
    borderRadius: "var(--radius-sm)",
    transition: "background var(--motion-fast) var(--ease-standard), border-color var(--motion-fast) var(--ease-standard), color var(--motion-fast) var(--ease-standard)",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  cameraGroup: { display: "flex", gap: 0, alignItems: "stretch", flexShrink: 0 },
  splitLeftButton: { borderTopRightRadius: 0, borderBottomRightRadius: 0 },
  qualityWrapper: { position: "relative", display: "flex" },
  qualityToggle: {
    color: "var(--text-strong)",
    paddingTop: 0,
    paddingBottom: 0,
    paddingLeft: "var(--space-2)",
    paddingRight: "var(--space-2)",
    height: "100%",
    background: "var(--surface-2)",
    border: "1px solid var(--border-strong)",
    borderTopLeftRadius: 0,
    borderBottomLeftRadius: 0,
    borderLeft: "1px solid var(--border-strong)",
    display: "flex",
    alignItems: "center",
    gap: "var(--space-1)",
    minWidth: 78,
    justifyContent: "center",
  },
  qualityLabel: { fontSize: "var(--font-size-xs)", minWidth: 28, textAlign: "center" },
  qualityMenu: { position: "absolute", bottom: "calc(100% + var(--space-1))", right: 0, background: "var(--surface-overlay)", border: "1px solid var(--border)", borderRadius: "var(--radius-sm)", overflow: "hidden", minWidth: 80, zIndex: 80, boxShadow: "var(--shadow-1)" },
  menuItem: { width: "100%", padding: "var(--space-2) var(--space-4)", fontSize: "var(--font-size-sm)", color: "var(--text-normal)", border: "none", cursor: "pointer", textAlign: "left" },
};
