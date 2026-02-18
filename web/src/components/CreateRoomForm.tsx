import { useState } from "react";
import { HashtagIcon, PlusIcon, SpeakerWaveIcon } from "@heroicons/react/24/outline";
import type { Room, Category } from "../types";
import { createRoom } from "../api/client";

interface Props {
  onRoomCreated: (room: Room) => void;
  categories: Category[];
  defaultCategoryId?: string;
}

export default function CreateRoomForm({ onRoomCreated, categories, defaultCategoryId }: Props) {
  const [newName, setNewName] = useState("");
  const [newType, setNewType] = useState<"text" | "voice">("text");
  const [categoryId, setCategoryId] = useState(defaultCategoryId || (categories[0]?.id ?? ""));
  const [error, setError] = useState("");

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    setError("");
    try {
      const room = await createRoom(trimmed, newType, categoryId || undefined);
      setNewName("");
      onRoomCreated(room);
    } catch {
      setError("Failed to create room");
    }
  };

  return (
    <>
      <form onSubmit={handleCreate} style={styles.form}>
        <button
          type="button"
          onClick={() => setNewType("text")}
          style={{
            ...styles.typeBtn,
            background: newType === "text" ? "var(--accent)" : "var(--surface-2)",
            color: newType === "text" ? "white" : "var(--text-muted)",
          }}
          title="Text channel"
          aria-label="Create text channel"
        >
          <HashtagIcon style={{ width: 14, height: 14 }} />
        </button>
        <button
          type="button"
          onClick={() => setNewType("voice")}
          style={{
            ...styles.typeBtn,
            background: newType === "voice" ? "var(--accent)" : "var(--surface-2)",
            color: newType === "voice" ? "white" : "var(--text-muted)",
          }}
          title="Voice channel"
          aria-label="Create voice channel"
        >
          <SpeakerWaveIcon style={{ width: 14, height: 14 }} />
        </button>
        <input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="New channel name..."
          maxLength={48}
          style={styles.input}
        />
        <button type="submit" disabled={!newName.trim()} style={styles.button} aria-label="Create channel">
          <PlusIcon style={{ width: 16, height: 16 }} />
        </button>
      </form>
      {categories.length > 0 && (
        <div style={styles.categoryRow}>
          <select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            style={styles.categorySelect}
            aria-label="Category"
          >
            <option value="">— No category —</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>
      )}
      {error && <p style={styles.errorText}>{error}</p>}
    </>
  );
}

const styles: Record<string, React.CSSProperties> = {
  form: {
    display: "flex",
    gap: 8,
    padding: 10,
    paddingBottom: 4,
    borderTop: "1px solid var(--border)",
    background: "var(--surface-1)",
  },
  categoryRow: {
    padding: "0 10px 10px",
    background: "var(--surface-1)",
  },
  categorySelect: {
    width: "100%",
    padding: "4px 8px",
    fontSize: 12,
    background: "var(--surface-0)",
    borderRadius: "var(--radius-sm)",
  },
  typeBtn: {
    width: 32,
    height: 32,
    padding: 0,
    borderRadius: "var(--radius-sm)",
    border: "1px solid var(--border)",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  input: {
    flex: 1,
    minWidth: 0,
  },
  button: {
    background: "var(--accent)",
    color: "white",
    width: 36,
    padding: 0,
    borderRadius: "var(--radius-sm)",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  errorText: {
    color: "var(--danger)",
    fontSize: 12,
    padding: "0 12px 8px",
  },
};
