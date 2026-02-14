import { useState } from "react";
import { Bars3Icon } from "@heroicons/react/24/outline";
import type { Room } from "../types";
import { updateRoom } from "../api/client";
import { useSidebarDrawer } from "./SidebarDrawerContext";

interface Props {
  room: Room;
  onRoomUpdated: (room: Room) => void;
  onClose: () => void;
}

export default function RoomSettings({ room, onRoomUpdated, onClose }: Props) {
  const { toggleSidebar, isMobile } = useSidebarDrawer();
  const [name, setName] = useState(room.name);
  const [audioQuality, setAudioQuality] = useState(room.audioQuality || "medium");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const isDirty =
    (name.trim() !== "" && name.trim() !== room.name) ||
    (room.type === "voice" && audioQuality !== (room.audioQuality || "medium"));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isDirty) return;
    setSaving(true);
    setError("");
    try {
      const data: { name: string; audioQuality?: string } = { name: name.trim() };
      if (room.type === "voice") {
        data.audioQuality = audioQuality;
      }
      const updated = await updateRoom(room.id, data);
      onRoomUpdated(updated);
    } catch {
      setError("Failed to update channel settings");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        {isMobile && (
          <button onClick={toggleSidebar} style={styles.hamburgerBtn} aria-label="Open sidebar">
            <Bars3Icon style={{ width: 24, height: 24 }} />
          </button>
        )}
        <button onClick={onClose} style={styles.backBtn}>← Back</button>
        <h2 style={styles.title}>
          {room.type === "text" ? "#" : "\uD83D\uDD0A"} {room.name} — Settings
        </h2>
      </div>
      <div style={styles.content}>
        <form onSubmit={handleSubmit} style={styles.section}>
          <label style={styles.label}>Channel Name</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={48}
            style={styles.input}
          />
          {room.type === "voice" && (
            <>
              <label style={{ ...styles.label, marginTop: 16 }}>Audio Quality</label>
              <select
                value={audioQuality}
                onChange={(e) => setAudioQuality(e.target.value)}
                style={styles.input}
              >
                <option value="low">Low (24 kbps)</option>
                <option value="medium">Medium (48 kbps)</option>
                <option value="high">High (96 kbps)</option>
              </select>
            </>
          )}
          {error && <p style={styles.error}>{error}</p>}
          <button type="submit" disabled={!isDirty || saving} style={{ ...styles.saveBtn, marginTop: 16 }}>
            {saving ? "Saving..." : "Save"}
          </button>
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
  hamburgerBtn: {
    background: "none",
    border: "none",
    color: "var(--text-secondary)",
    padding: 4,
    display: "flex",
    cursor: "pointer",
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
  input: {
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
    alignSelf: "flex-start",
  },
  error: {
    color: "var(--danger)",
    fontSize: 13,
  },
};
