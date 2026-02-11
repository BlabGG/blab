import { useState, useEffect, useCallback, useRef } from "react";
import type { Room } from "../types";
import { listRooms, createRoom, reorderRooms } from "../api/client";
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

  const dragSection = useRef<"text" | "voice" | null>(null);
  const dragIndex = useRef<number>(-1);
  const [dropTarget, setDropTarget] = useState<{ section: "text" | "voice"; index: number } | null>(null);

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

  const sortByPosition = (a: Room, b: Room) => a.position - b.position;

  const handleDrop = (
    section: "text" | "voice",
    dropIndex: number,
  ) => {
    setDropTarget(null);
    if (dragSection.current !== section || dragIndex.current === dropIndex) return;

    const sectionRooms = rooms
      .filter((r) => (section === "text" ? r.type === "text" : r.type !== "text"))
      .sort(sortByPosition);

    const reordered = [...sectionRooms];
    const [moved] = reordered.splice(dragIndex.current, 1);
    reordered.splice(dropIndex, 0, moved);

    const newIDs = reordered.map((r) => r.id);

    // Optimistically update positions
    const updatedRooms = rooms.map((r) => {
      const idx = newIDs.indexOf(r.id);
      if (idx !== -1) {
        return { ...r, position: idx };
      }
      return r;
    });
    const prevRooms = rooms;
    setRooms(updatedRooms);

    reorderRooms(newIDs).catch(() => {
      setRooms(prevRooms);
    });
  };

  const textRooms = rooms.filter((r) => r.type === "text").sort(sortByPosition);
  const voiceRooms = rooms.filter((r) => r.type !== "text").sort(sortByPosition);

  const renderSection = (
    section: "text" | "voice",
    sectionRooms: Room[],
  ) =>
    sectionRooms.map((room, index) => {
      const showBefore =
        dropTarget?.section === section &&
        dropTarget.index === index &&
        dragSection.current === section &&
        dragIndex.current !== index &&
        dragIndex.current !== index - 1;
      const showAfter =
        index === sectionRooms.length - 1 &&
        dropTarget?.section === section &&
        dropTarget.index === sectionRooms.length &&
        dragSection.current === section &&
        dragIndex.current !== sectionRooms.length - 1;

      return (
        <div key={room.id} style={{ position: "relative" }}>
          {showBefore && <div style={styles.indicator} />}
          <RoomItem
            room={room}
            isActive={room.id === currentRoomId}
            onClick={() => onSelectRoom(room)}
            onSettings={() => onOpenSettings(room)}
            onDragStart={() => {
              dragSection.current = section;
              dragIndex.current = index;
            }}
            onDragOver={(e) => {
              e.preventDefault();
              const rect = e.currentTarget.getBoundingClientRect();
              const midY = rect.top + rect.height / 2;
              const targetIndex = e.clientY < midY ? index : index + 1;
              setDropTarget((prev) =>
                prev?.section === section && prev.index === targetIndex
                  ? prev
                  : { section, index: targetIndex },
              );
            }}
            onDrop={(e) => {
              e.preventDefault();
              const rect = e.currentTarget.getBoundingClientRect();
              const midY = rect.top + rect.height / 2;
              const targetIndex = e.clientY < midY ? index : index + 1;
              const finalIndex =
                dragIndex.current < targetIndex ? targetIndex - 1 : targetIndex;
              handleDrop(section, finalIndex);
            }}
          />
          {showAfter && <div style={styles.indicatorBottom} />}
        </div>
      );
    });

  return (
    <div style={styles.container}>
      <div style={styles.list}>
        <h3 style={styles.header}>Text Channels</h3>
        <div onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropTarget(null);
        }}>
          {renderSection("text", textRooms)}
        </div>
        {textRooms.length === 0 && (
          <p style={styles.empty}>No text channels</p>
        )}

        <h3 style={{ ...styles.header, marginTop: 8 }}>Voice Channels</h3>
        <div onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropTarget(null);
        }}>
          {renderSection("voice", voiceRooms)}
        </div>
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
  indicator: {
    position: "absolute",
    top: -1,
    left: 4,
    right: 4,
    height: 2,
    background: "#3b82f6",
    borderRadius: 1,
    pointerEvents: "none",
    zIndex: 1,
  },
  indicatorBottom: {
    position: "absolute",
    bottom: -1,
    left: 4,
    right: 4,
    height: 2,
    background: "#3b82f6",
    borderRadius: 1,
    pointerEvents: "none",
    zIndex: 1,
  },
};
