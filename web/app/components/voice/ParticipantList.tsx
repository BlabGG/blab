import { useState, useEffect, useMemo } from "react";
import { useParticipants, useTracks, VideoTrack } from "@livekit/components-react";
import { Track } from "livekit-client";
import { useServerStore } from "../../stores/serverStore";
import type { User } from "../../types";
import ParticipantTile from "./ParticipantTile";

export default function ParticipantList() {
  const participants = useParticipants();
  const [users, setUsers] = useState<User[]>([]);
  const serverUsers = useServerStore((s) => s.users);
  const allTracks = useTracks([Track.Source.Camera, Track.Source.ScreenShare], { onlySubscribed: false });

  const cameraTracks = useMemo(
    () => allTracks.filter((t) => t.source === Track.Source.Camera),
    [allTracks]
  );

  const screenShareTracks = useMemo(
    () => allTracks.filter((t) => t.source === Track.Source.ScreenShare),
    [allTracks]
  );

  useEffect(() => {
    setUsers(serverUsers);
  }, [serverUsers]);

  const usersByName = useMemo(
    () => new Map(users.map((u) => [u.username, u])),
    [users]
  );

  const videoParticipantIds = useMemo(
    () => new Set(allTracks.map((t) => t.participant.identity)),
    [allTracks]
  );

  const videoParticipants = participants.filter((p) => videoParticipantIds.has(p.identity));
  const audioOnlyParticipants = participants.filter((p) => !videoParticipantIds.has(p.identity));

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
              return (
                <div
                  key={trackRef.publication.trackSid}
                  style={{
                    ...styles.videoTile,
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
            {hasVideo ? `Audio Only — ${audioOnlyParticipants.length}` : `In Room — ${participants.length}`}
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
  video: { width: "100%", height: "100%", objectFit: "cover" },
  screenShareVideo: { width: "100%", height: "100%", objectFit: "contain" },
  videoPlaceholder: { width: "100%", height: "100%", background: "var(--surface-2)" },
  nameOverlay: { position: "absolute", bottom: 0, left: 0, right: 0, padding: "var(--space-1) var(--space-2)", background: "var(--overlay-video-label)", color: "white", fontSize: "var(--font-size-sm)", fontWeight: 500 },
  list: { flex: 1, paddingLeft: "var(--space-4)", paddingRight: "var(--space-4)", display: "flex", flexDirection: "column", gap: "var(--space-2)" },
};
