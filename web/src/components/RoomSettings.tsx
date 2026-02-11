import { useState } from "react";
import type { Room } from "../types";
import { updateRoom } from "../api/client";

interface Props {
  room: Room;
  onRoomUpdated: (room: Room) => void;
  onClose: () => void;
}

export default function RoomSettings({ room, onRoomUpdated, onClose }: Props) {
  const [name, setName] = useState(room.name);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const isDirty = name.trim() !== "" && name.trim() !== room.name;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isDirty) return;
    setSaving(true);
    setError("");
    try {
      const updated = await updateRoom(room.id, { name: name.trim() });
      onRoomUpdated(updated);
    } catch {
      setError("Failed to update channel name");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <button onClick={onClose} style={styles.backBtn}>← Back</button>
        <h2 style={styles.title}>
          {room.type === "text" ? "#" : "\uD83D\uDD0A"} {room.name} — Settings
        </h2>
      </div>
      <div style={styles.content}>
        <form onSubmit={handleSubmit} style={styles.section}>
          <label style={styles.label}>Channel Name</label>
          <div style={styles.row}>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={48}
              style={styles.input}
            />
            <button type="submit" disabled={!isDirty || saving} style={styles.saveBtn}>
              {saving ? "Saving..." : "Save"}
            </button>
          </div>
          {error && <p style={styles.error}>{error}</p>}
        </form>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    flex: 1,
    display: "flex",
    flexDirection: "column",
    overflow: "auto",
  },
  header: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    padding: "16px 24px",
    borderBottom: "1px solid var(--border)",
  },
  backBtn: {
    background: "var(--bg-tertiary)",
    color: "var(--text-secondary)",
    padding: "6px 12px",
    fontSize: 13,
    cursor: "pointer",
    flexShrink: 0,
  },
  title: {
    fontSize: 18,
    fontWeight: 600,
    color: "var(--text-primary)",
  },
  content: {
    padding: 24,
    maxWidth: 600,
  },
  section: {
    display: "flex",
    flexDirection: "column",
    gap: 8,
  },
  label: {
    fontSize: 13,
    fontWeight: 600,
    textTransform: "uppercase",
    letterSpacing: 0.5,
    color: "var(--text-secondary)",
  },
  row: {
    display: "flex",
    gap: 8,
  },
  input: {
    flex: 1,
    padding: "8px 12px",
    fontSize: 14,
  },
  saveBtn: {
    background: "var(--accent)",
    color: "white",
    padding: "8px 20px",
    fontSize: 14,
    fontWeight: 600,
    cursor: "pointer",
  },
  error: {
    color: "var(--danger)",
    fontSize: 13,
  },
};
