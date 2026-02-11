import { useState, useEffect, useMemo } from "react";
import { useParticipants } from "@livekit/components-react";
import { listUsers } from "../api/client";
import type { User } from "../types";
import ParticipantTile from "./ParticipantTile";

export default function ParticipantList() {
  const participants = useParticipants();
  const [users, setUsers] = useState<User[]>([]);

  useEffect(() => {
    listUsers().then(setUsers).catch(() => {});
  }, []);

  const usersByName = useMemo(
    () => new Map(users.map((u) => [u.username, u])),
    [users]
  );

  return (
    <div style={styles.container}>
      <h3 style={styles.header}>
        In Room — {participants.length}
      </h3>
      <div style={styles.list}>
        {participants.map((p) => (
          <ParticipantTile key={p.sid} participant={p} user={usersByName.get(p.identity)} />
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
