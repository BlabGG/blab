import { useState } from "react";
import type { Room } from "../types";
import { createRoom } from "../api/client";

interface Props {
  onRoomCreated: (room: Room) => void;
}

export default function CreateRoomForm({ onRoomCreated }: Props) {
  const [newName, setNewName] = useState("");
  const [newType, setNewType] = useState<"text" | "voice">("text");
  const [error, setError] = useState("");

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    setError("");
    try {
      const room = await createRoom(trimmed, newType);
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
            background: newType === "text" ? "var(--accent)" : "var(--bg-tertiary)",
            color: newType === "text" ? "white" : "var(--text-secondary)",
          }}
          title="Text channel"
        >
          #
        </button>
        <button
          type="button"
          onClick={() => setNewType("voice")}
          style={{
            ...styles.typeBtn,
            background: newType === "voice" ? "var(--accent)" : "var(--bg-tertiary)",
            color: newType === "voice" ? "white" : "var(--text-secondary)",
          }}
          title="Voice channel"
        >
          {"\uD83D\uDD0A"}
        </button>
        <input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="New channel name..."
          maxLength={48}
          style={styles.input}
        />
        <button type="submit" disabled={!newName.trim()} style={styles.button}>
          +
        </button>
      </form>
      {error && <p style={styles.errorText}>{error}</p>}
    </>
  );
}

const styles: Record<string, React.CSSProperties> = {
  form: {
    display: "flex",
    gap: 8,
    padding: 12,
    borderTop: "1px solid var(--border)",
  },
  typeBtn: {
    width: 32,
    height: 32,
    padding: 0,
    fontSize: 14,
    fontWeight: 700,
    borderRadius: 4,
    border: "none",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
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
    fontSize: 18,
    fontWeight: 700,
  },
  errorText: {
    color: "var(--danger)",
    fontSize: 12,
    padding: "0 12px 8px",
  },
};
