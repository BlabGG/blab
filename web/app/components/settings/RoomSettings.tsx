import { useState } from "react";
import type { Room, Category } from "../../types";
import type { ScopedApi } from "../../services/api/client";
import { ArrowLeftIcon, HashtagIcon, SpeakerWaveIcon } from "@heroicons/react/24/outline";
import RoomHeader from "../shared/RoomHeader";
import {
  fieldLabel,
  panelBackButton,
  panelTitle,
  primaryButton,
  settingsContent,
  settingsForm,
} from "../../styles/shared";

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
  const assignableCategories = categories.filter((c) => !c.isSystem);

  return (
    <div style={styles.container}>
      <RoomHeader style={{ gap: "var(--space-3)" }}>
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
            aria-label="Channel name"
            style={styles.input}
          />
          {room.type === "voice" && (
            <>
              <label style={{ ...styles.label, marginTop: "var(--space-4)" }}>Audio Quality</label>
              <select
                value={audioQuality}
                onChange={(e) => setAudioQuality(e.target.value)}
                style={styles.input}
                aria-label="Audio quality"
              >
                <option value="low">Low (24 kbps)</option>
                <option value="medium">Medium (48 kbps)</option>
                <option value="high">High (96 kbps)</option>
              </select>
            </>
          )}
          {assignableCategories.length > 0 && (
            <>
              <label htmlFor="room-category" style={{ ...styles.label, marginTop: "var(--space-4)" }}>Category</label>
              <select
                id="room-category"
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
          <button type="submit" disabled={!isDirty || saving} style={{ ...styles.saveBtn, marginTop: "var(--space-4)" }}>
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
  backBtn: panelBackButton,
  title: panelTitle,
  content: settingsContent,
  section: settingsForm,
  label: fieldLabel,
  input: {
    padding: "9px 12px",
    fontSize: "var(--font-size-md)",
    background: "var(--surface-0)",
  },
  saveBtn: { ...primaryButton, alignSelf: "flex-start" },
  error: {
    color: "var(--danger)",
    fontSize: "var(--font-size-sm)",
  },
};
