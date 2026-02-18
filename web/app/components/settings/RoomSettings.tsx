import { useState } from "react";
import type { Room, Category } from "../../types";
import type { ScopedApi } from "../../services/api/client";
import { ArrowLeftIcon, HashtagIcon, SpeakerWaveIcon } from "@heroicons/react/24/outline";
import RoomHeader from "../shared/RoomHeader";

interface Props {
  api: ScopedApi;
  room: Room;
  categories: Category[];
  onRoomUpdated: (room: Room) => void;
  onClose: () => void;
}

export default function RoomSettings({ api, room, categories, onRoomUpdated, onClose }: Props) {
  const [name, setName] = useState(room.name);
  const [audioQuality, setAudioQuality] = useState(room.audioQuality || "medium");
  const [categoryId, setCategoryId] = useState(room.categoryId || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const isDirty =
    (name.trim() !== "" && name.trim() !== room.name) ||
    (room.type === "voice" && audioQuality !== (room.audioQuality || "medium")) ||
    categoryId !== (room.categoryId || "");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isDirty) return;
    setSaving(true);
    setError("");
    try {
      const data: { name: string; audioQuality?: string; categoryId?: string } = { name: name.trim() };
      if (room.type === "voice") {
        data.audioQuality = audioQuality;
      }
      if (categoryId && categoryId !== (room.categoryId || "")) {
        data.categoryId = categoryId;
      }
      const updated = await api.updateRoom(room.id, data);
      onRoomUpdated(updated);
    } catch {
      setError("Failed to update channel settings");
    } finally {
      setSaving(false);
    }
  };

  // Only show non-system categories for channel assignment
  const assignableCategories = categories.filter((c) => !c.isSystem || c.id !== "cat_dm");

  return (
    <div style={styles.container}>
      <RoomHeader style={{ gap: 12 }}>
        <button onClick={onClose} style={styles.backBtn} aria-label="Back">
          <ArrowLeftIcon style={{ width: 18, height: 18 }} />
        </button>
        <h2 style={styles.title}>
          {room.type === "text" ? (
            <HashtagIcon style={{ width: 15, height: 15 }} />
          ) : (
            <SpeakerWaveIcon style={{ width: 15, height: 15 }} />
          )}{" "}
          {room.name} - Settings
        </h2>
      </RoomHeader>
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
          {assignableCategories.length > 0 && (
            <>
              <label style={{ ...styles.label, marginTop: 16 }}>Category</label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                style={styles.input}
              >
                <option value="">— None —</option>
                {assignableCategories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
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
  backBtn: {
    background: "var(--surface-2)",
    color: "var(--text-normal)",
    border: "1px solid var(--border-strong)",
    borderRadius: "var(--radius-sm)",
    width: 32,
    height: 32,
    padding: 0,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    cursor: "pointer",
  },
  title: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    fontSize: 17,
    fontWeight: 650,
    color: "var(--text-strong)",
    lineHeight: 1,
  },
  content: {
    padding: 24,
    maxWidth: 600,
  },
  section: {
    display: "flex",
    flexDirection: "column",
    gap: 10,
  },
  label: {
    fontSize: 13,
    fontWeight: 700,
    textTransform: "uppercase",
    letterSpacing: "0.06em",
    color: "var(--text-muted)",
  },
  input: {
    padding: "9px 12px",
    fontSize: 14,
    background: "var(--surface-0)",
  },
  saveBtn: {
    background: "var(--accent)",
    color: "white",
    padding: "10px 20px",
    fontSize: 14,
    fontWeight: 650,
    cursor: "pointer",
    borderRadius: "var(--radius-sm)",
    alignSelf: "flex-start",
  },
  error: {
    color: "var(--danger)",
    fontSize: 13,
  },
};
