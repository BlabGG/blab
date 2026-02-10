import { useParticipants } from "@livekit/components-react";
import ParticipantTile from "./ParticipantTile";

export default function ParticipantList() {
  const participants = useParticipants();

  return (
    <div style={styles.container}>
      <h3 style={styles.header}>
        In Room — {participants.length}
      </h3>
      <div style={styles.list}>
        {participants.map((p) => (
          <ParticipantTile key={p.sid} participant={p} />
        ))}
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    flex: 1,
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
  },
  header: {
    padding: "16px 24px 12px",
    fontSize: 14,
    color: "var(--text-secondary)",
  },
  list: {
    flex: 1,
    overflow: "auto",
    padding: "0 24px",
    display: "flex",
    flexDirection: "column",
    gap: 8,
  },
};
