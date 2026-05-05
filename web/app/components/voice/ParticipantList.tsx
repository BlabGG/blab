import { useState, useEffect, useMemo } from "react";
import { useParticipants, useRoomContext, useTracks, VideoTrack } from "@livekit/components-react";
import { RoomEvent, Track } from "livekit-client";
import { useServerStore } from "../../stores/serverStore";
import type { User } from "../../types";
import { cameraOrientationForParticipant } from "../../utils/videoOrientation";
import ParticipantTile from "./ParticipantTile";

export default function ParticipantList() {
  const participants = useParticipants();
  const lkRoom = useRoomContext();
  const [, setOrientationVersion] = useState(0);
  const [users, setUsers] = useState<User[]>([]);
  const serverUsers = useServerStore((s) => s.users);
  const allTracks = useTracks([Track.Source.Camera, Track.Source.ScreenShare], { onlySubscribed: false });

  const visibleParticipants = useMemo(
    () => participants.filter((p) => p.identity.trim() !== ""),
    [participants]
  );

  const activeVideoTracks = useMemo(
    () => allTracks.filter((t) => t.participant.identity.trim() !== "" && !t.publication.isMuted),
    [allTracks]
  );

  const cameraTracks = useMemo(
    () => activeVideoTracks.filter((t) => t.source === Track.Source.Camera),
    [activeVideoTracks]
  );

  const screenShareTracks = useMemo(
    () => activeVideoTracks.filter((t) => t.source === Track.Source.ScreenShare),
    [activeVideoTracks]
  );

  useEffect(() => {
    setUsers(serverUsers);
  }, [serverUsers]);

  useEffect(() => {
    const refreshOrientation = () => setOrientationVersion((v) => v + 1);
    lkRoom.on(RoomEvent.ParticipantAttributesChanged, refreshOrientation);
    lkRoom.on(RoomEvent.TrackSubscribed, refreshOrientation);
    return () => {
      lkRoom.off(RoomEvent.ParticipantAttributesChanged, refreshOrientation);
      lkRoom.off(RoomEvent.TrackSubscribed, refreshOrientation);
    };
  }, [lkRoom]);

  const usersByName = useMemo(
    () => new Map(users.map((u) => [u.username, u])),
    [users]
  );

  const videoParticipantIds = useMemo(
    () => new Set(activeVideoTracks.map((t) => t.participant.identity)),
    [activeVideoTracks]
  );

  const videoParticipants = visibleParticipants.filter((p) => videoParticipantIds.has(p.identity));
  const audioOnlyParticipants = visibleParticipants.filter((p) => !videoParticipantIds.has(p.identity));

  const hasVideo = cameraTracks.length > 0 || screenShareTracks.length > 0;

  return (
    <div style={styles.container}>
      {hasVideo && (
        <>
          <h3 style={styles.header}>
            Video — {videoParticipants.length}
          </h3>
          <div style={styles.videoGrid}>
            {screenShareTracks.map((trackRef) => {
              const p = trackRef.participant;
              return (
                <div
                  key={trackRef.publication.trackSid}
                  style={{
                    ...styles.videoTile,
                    gridColumn: "1 / -1",
                    borderColor: p.isSpeaking ? "var(--success)" : "var(--border)",
                  }}
                >
                  {trackRef.publication.track ? (
                    <VideoTrack trackRef={trackRef} style={styles.screenShareVideo} />
                  ) : (
                    <div style={styles.videoPlaceholder} />
                  )}
                  <div style={styles.nameOverlay}>{p.identity} — Screen</div>
                </div>
              );
            })}
            {cameraTracks.map((trackRef) => {
              const p = trackRef.participant;
              const orientation = cameraOrientationForParticipant(p, trackRef.publication);
              return (
                <div
                  key={trackRef.publication.trackSid}
                  style={{
                    ...styles.videoTile,
                    ...(orientation === "portrait" ? styles.portraitVideoTile : null),
                    borderColor: p.isSpeaking ? "var(--success)" : "var(--border)",
                  }}
                >
                  {trackRef.publication.track ? (
                    <VideoTrack trackRef={trackRef} style={styles.video} />
                  ) : (
                    <div style={styles.videoPlaceholder} />
                  )}
                  <div style={styles.nameOverlay}>{p.identity}</div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {audioOnlyParticipants.length > 0 && (
        <>
          <h3 style={styles.header}>
            {hasVideo ? `Audio Only — ${audioOnlyParticipants.length}` : `In Room — ${visibleParticipants.length}`}
          </h3>
          <div style={styles.list}>
            {audioOnlyParticipants.map((p) => (
              <ParticipantTile key={p.sid} participant={p} user={usersByName.get(p.identity)} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: { flex: 1, display: "flex", flexDirection: "column", overflow: "auto" },
  header: { padding: "var(--space-3) var(--space-4) var(--space-2)", fontSize: "var(--font-size-md)", color: "var(--text-muted)", fontWeight: 650 },
  videoGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(280px, 100%), 1fr))", gap: "var(--space-3)", paddingLeft: "var(--space-4)", paddingRight: "var(--space-4)" },
  videoTile: { position: "relative", borderRadius: "var(--radius-md)", border: "2px solid var(--border)", overflow: "hidden", background: "var(--surface-1)", aspectRatio: "16 / 9", transition: "border-color var(--motion-normal) var(--ease-standard)" },
  portraitVideoTile: { aspectRatio: "9 / 16", maxHeight: "min(70vh, 560px)", justifySelf: "center", width: "min(100%, 360px)" },
  video: { width: "100%", height: "100%", objectFit: "cover" },
  screenShareVideo: { width: "100%", height: "100%", objectFit: "contain" },
  videoPlaceholder: { width: "100%", height: "100%", background: "var(--surface-2)" },
  nameOverlay: { position: "absolute", bottom: 0, left: 0, right: 0, padding: "var(--space-1) var(--space-2)", background: "var(--overlay-video-label)", color: "white", fontSize: "var(--font-size-sm)", fontWeight: 500 },
  list: { flex: 1, paddingLeft: "var(--space-4)", paddingRight: "var(--space-4)", display: "flex", flexDirection: "column", gap: "var(--space-2)" },
};
