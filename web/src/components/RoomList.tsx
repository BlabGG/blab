import { useState, useEffect, useCallback } from "react";
import type { Room } from "../types";
import { listRooms, createRoom } from "../api/client";
import RoomItem from "./RoomItem";

interface Props {
  currentRoomId: string | null;
  onSelectRoom: (room: Room) => void;
  onOpenSettings: (room: Room) => void;
}

export default function RoomList({ currentRoomId, onSelectRoom, onOpenSettings }: Props) {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [newName, setNewName] = useState("");
  const [newType, setNewType] = useState<"text" | "voice">("text");
  const [error, setError] = useState("");

  const fetchRooms = useCallback(async () => {
    try {
      const data = await listRooms();
      setRooms(data ?? []);
    } catch {
      /* ignore polling errors */
    }
  }, []);

  useEffect(() => {
    fetchRooms();
    const id = setInterval(fetchRooms, 5000);
    return () => clearInterval(id);
  }, [fetchRooms]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    setError("");
    try {
      const room = await createRoom(trimmed, newType);
      setNewName("");
      setRooms((prev) => [...prev, room]);
      onSelectRoom(room);
    } catch {
      setError("Failed to create room");
    }
  };

  const textRooms = rooms.filter((r) => r.type === "text");
  const voiceRooms = rooms.filter((r) => r.type !== "text");

  return (
    <div style={styles.container}>
      <div style={styles.list}>
        <h3 style={styles.header}>Text Channels</h3>
        {textRooms.map((room) => (
          <RoomItem
            key={room.id}
            room={room}
            isActive={room.id === currentRoomId}
            onClick={() => onSelectRoom(room)}
            onSettings={() => onOpenSettings(room)}
          />
        ))}
        {textRooms.length === 0 && (
          <p style={styles.empty}>No text channels</p>
        )}

        <h3 style={{ ...styles.header, marginTop: 8 }}>Voice Channels</h3>
        {voiceRooms.map((room) => (
          <RoomItem
            key={room.id}
            room={room}
            isActive={room.id === currentRoomId}
            onClick={() => onSelectRoom(room)}
            onSettings={() => onOpenSettings(room)}
          />
        ))}
        {voiceRooms.length === 0 && (
          <p style={styles.empty}>No voice channels</p>
        )}
      </div>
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
      {error && <p style={styles.error}>{error}</p>}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    display: "flex",
    flexDirection: "column",
    height: "100%",
  },
  header: {
    padding: "16px 16px 8px",
    fontSize: 12,
    textTransform: "uppercase",
    letterSpacing: 1,
    color: "var(--text-secondary)",
  },
  list: {
    flex: 1,
    overflow: "auto",
    padding: "4px 8px",
  },
  empty: {
    padding: "12px 8px",
    color: "var(--text-secondary)",
    fontSize: 13,
  },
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
  error: {
    color: "var(--danger)",
    fontSize: 12,
    padding: "0 12px 8px",
  },
};
