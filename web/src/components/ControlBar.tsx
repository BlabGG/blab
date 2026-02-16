import { useState, useRef, useEffect } from "react";
import { useLocalParticipant } from "@livekit/components-react";
import { VideoPresets, ScreenSharePresets, Track, type VideoPreset, type LocalVideoTrack } from "livekit-client";
import { VideoCameraIcon, VideoCameraSlashIcon, ChevronUpIcon, ComputerDesktopIcon, SpeakerXMarkIcon, SpeakerWaveIcon } from "@heroicons/react/24/outline";
import { useSidebarDrawer } from "./SidebarDrawerContext";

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
  onLeave: () => void;
}

export default function ControlBar({ onLeave }: Props) {
  const { isMobile } = useSidebarDrawer();
  const { localParticipant, isMicrophoneEnabled, isCameraEnabled, isScreenShareEnabled } = useLocalParticipant();
  const [quality, setQuality] = useState(DEFAULT_QUALITY);
  const [showQualityMenu, setShowQualityMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const [screenShareQuality, setScreenShareQuality] = useState(DEFAULT_SCREEN_SHARE_QUALITY);
  const [showScreenShareQualityMenu, setShowScreenShareQualityMenu] = useState(false);
  const screenShareMenuRef = useRef<HTMLDivElement>(null);

  const selectedPreset = qualityOptions.find((o) => o.label === quality)!.preset;
  const selectedScreenSharePreset = screenShareQualityOptions.find((o) => o.label === screenShareQuality)!.preset;

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setShowQualityMenu(false);
      }
      if (screenShareMenuRef.current && !screenShareMenuRef.current.contains(e.target as Node)) {
        setShowScreenShareQualityMenu(false);
      }
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  const toggleMute = async () => {
    await localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled);
  };

  const toggleCamera = async () => {
    await localParticipant.setCameraEnabled(
      !isCameraEnabled,
      { resolution: selectedPreset.resolution },
      { videoEncoding: selectedPreset.encoding },
    );
  };

  const toggleScreenShare = async () => {
    await localParticipant.setScreenShareEnabled(
      !isScreenShareEnabled,
      { resolution: selectedScreenSharePreset.resolution },
      { videoEncoding: selectedScreenSharePreset.encoding },
    );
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
      }
    }
  };

  const btnStyle = isMobile ? { ...styles.button, ...styles.buttonMobile } : styles.button;

  return (
    <div style={{ ...styles.bar, ...(isMobile ? styles.barMobile : {}) }}>
      <button onClick={toggleMute} style={{
        ...btnStyle,
        ...styles.muteButton,
        background: isMicrophoneEnabled ? "var(--surface-2)" : "var(--danger)",
      }} aria-label={isMicrophoneEnabled ? "Mute microphone" : "Unmute microphone"}>
        {isMicrophoneEnabled
          ? <><SpeakerWaveIcon style={{ width: 16, height: 16 }} />{!isMobile && " Mute"}</>
          : <><SpeakerXMarkIcon style={{ width: 16, height: 16 }} />{!isMobile && " Unmute"}</>
        }
      </button>
      <div style={styles.cameraGroup}>
        <button onClick={toggleCamera} style={{
          ...btnStyle,
          ...styles.cameraButton,
          background: isCameraEnabled ? "var(--success)" : "var(--surface-2)",
        }} aria-label={isCameraEnabled ? "Turn camera off" : "Turn camera on"}>
          {isCameraEnabled
            ? <><VideoCameraIcon style={{ width: 16, height: 16 }} />{!isMobile && " Camera Off"}</>
            : <><VideoCameraSlashIcon style={{ width: 16, height: 16 }} />{!isMobile && " Camera On"}</>
          }
        </button>
        <div style={styles.qualityWrapper} ref={menuRef}>
          <button
            onClick={() => setShowQualityMenu((v) => !v)}
            style={{ ...styles.button, ...styles.qualityToggle }}
            title="Video quality"
          >
            <span style={styles.qualityLabel}>{quality}</span>
            <ChevronUpIcon style={{
              width: 14,
              height: 14,
              transition: "transform 0.15s",
              transform: showQualityMenu ? "rotate(0deg)" : "rotate(180deg)",
            }} />
          </button>
          {showQualityMenu && (
            <div style={styles.qualityMenu}>
              {qualityOptions.map((o) => (
                <button
                  key={o.label}
                  onClick={() => changeQuality(o.label)}
                  style={{
                    ...styles.menuItem,
                    background: o.label === quality ? "var(--bg-tertiary)" : "transparent",
                  }}
                >
                  {o.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      <div style={styles.cameraGroup}>
        <button onClick={toggleScreenShare} style={{
          ...btnStyle,
          ...styles.cameraButton,
          background: isScreenShareEnabled ? "var(--success)" : "var(--surface-2)",
        }} aria-label={isScreenShareEnabled ? "Stop screen sharing" : "Share screen"}>
          <ComputerDesktopIcon style={{ width: 16, height: 16 }} />
          {!isMobile && (isScreenShareEnabled ? " Stop Share" : " Share Screen")}
        </button>
        <div style={styles.qualityWrapper} ref={screenShareMenuRef}>
          <button
            onClick={() => setShowScreenShareQualityMenu((v) => !v)}
            style={{
              ...styles.button,
              ...styles.qualityToggle,
              background: isScreenShareEnabled ? "var(--success)" : "var(--surface-2)",
            }}
            title="Screen share quality"
          >
            <span style={styles.qualityLabel}>{screenShareQuality}</span>
            <ChevronUpIcon style={{
              width: 14,
              height: 14,
              transition: "transform 0.15s",
              transform: showScreenShareQualityMenu ? "rotate(0deg)" : "rotate(180deg)",
            }} />
          </button>
          {showScreenShareQualityMenu && (
            <div style={styles.qualityMenu}>
              {screenShareQualityOptions.map((o) => (
                <button
                  key={o.label}
                  onClick={() => {
                    setScreenShareQuality(o.label);
                    setShowScreenShareQualityMenu(false);
                  }}
                  style={{
                    ...styles.menuItem,
                    background: o.label === screenShareQuality ? "var(--bg-tertiary)" : "transparent",
                  }}
                >
                  {o.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      <button onClick={onLeave} style={{ ...btnStyle, background: "var(--danger)" }} aria-label="Leave voice channel">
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
    background: "var(--surface-0)",
    justifyContent: "center",
    alignItems: "center",
  },
  barMobile: {
    flexWrap: "wrap",
    gap: 8,
    padding: 12,
  },
  button: {
    color: "white",
    padding: "10px 24px",
    fontSize: 14,
    fontWeight: 500,
    border: "1px solid rgba(255,255,255,0.08)",
    borderRadius: "var(--radius-sm)",
  },
  buttonMobile: {
    padding: "10px 12px",
  },
  cameraGroup: {
    display: "flex",
    gap: 0,
    alignItems: "stretch",
  },
  cameraButton: {
    borderTopRightRadius: 0,
    borderBottomRightRadius: 0,
    display: "flex",
    alignItems: "center",
    gap: 6,
  },
  muteButton: {
    display: "flex",
    alignItems: "center",
    gap: 6,
  },
  qualityWrapper: {
    position: "relative",
    display: "flex",
  },
  qualityToggle: {
    padding: "0 8px",
    height: "100%",
    background: "var(--surface-2)",
    borderTopLeftRadius: 0,
    borderBottomLeftRadius: 0,
    borderLeft: "1px solid rgba(255,255,255,0.1)",
    display: "flex",
    alignItems: "center",
    gap: 4,
  },
  qualityLabel: {
    fontSize: 12,
    minWidth: 36,
    textAlign: "center",
  },
  qualityMenu: {
    position: "absolute",
    bottom: "calc(100% + 4px)",
    right: 0,
    background: "var(--surface-overlay)",
    border: "1px solid var(--border)",
    borderRadius: 6,
    overflow: "hidden",
    minWidth: 80,
    zIndex: 10,
  },
  menuItem: {
    width: "100%",
    padding: "8px 16px",
    fontSize: 13,
    color: "var(--text-normal)",
    border: "none",
    cursor: "pointer",
    textAlign: "left",
  },
};
