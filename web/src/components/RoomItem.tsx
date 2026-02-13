import { useState } from "react";
import type { Room } from "../types";

interface Props {
  room: Room;
  isActive: boolean;
  hasUnread?: boolean;
  mentionCount?: number;
  onClick: () => void;
  onSettings: () => void;
  onDragStart: (e: React.DragEvent) => void;
  onDragOver: (e: React.DragEvent) => void;
  onDrop: (e: React.DragEvent) => void;
}

export default function RoomItem({
  room,
  isActive,
  hasUnread,
  mentionCount,
  onClick,
  onSettings,
  onDragStart,
  onDragOver,
  onDrop,
}: Props) {
  const [hovered, setHovered] = useState(false);
  const [cogHovered, setCogHovered] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  return (
    <button
      draggable
      onDragStart={(e) => {
        setIsDragging(true);
        onDragStart(e);
      }}
      onDragEnd={() => setIsDragging(false)}
      onDragOver={onDragOver}
      onDrop={(e) => {
        setIsDragging(false);
        onDrop(e);
      }}
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        ...styles.item,
        background: isActive ? "var(--bg-tertiary)" : "transparent",
        opacity: isDragging ? 0.4 : 1,
      }}
    >
      <span style={styles.icon}>{room.type === "text" ? "#" : "\uD83D\uDD0A"}</span>
      <span style={styles.name}>{room.name}</span>
      {!isActive && !hovered && mentionCount && mentionCount > 0 ? (
        <span style={styles.mentionBadge}>{mentionCount}</span>
      ) : hasUnread && !isActive && !hovered ? (
        <span style={styles.unreadDot} />
      ) : null}
      {hovered && (
        <span
          role="button"
          onClick={(e) => {
            e.stopPropagation();
            onSettings();
          }}
          onMouseEnter={() => setCogHovered(true)}
          onMouseLeave={() => setCogHovered(false)}
          style={{
            ...styles.cog,
            color: cogHovered ? "white" : "var(--text-secondary)",
          }}
        >
          ⚙
        </span>
      )}
    </button>
  );
}

const styles: Record<string, React.CSSProperties> = {
  item: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    width: "100%",
    padding: "8px 12px",
    borderRadius: 6,
    color: "var(--text-primary)",
    textAlign: "left",
    fontSize: 14,
    position: "relative",
    cursor: "pointer",
  },
  icon: {
    color: "var(--text-secondary)",
    fontWeight: 700,
    fontSize: 16,
  },
  name: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    flex: 1,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: "50%",
    background: "var(--danger)",
    flexShrink: 0,
  },
  mentionBadge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    background: "var(--danger)",
    color: "white",
    fontSize: 11,
    fontWeight: 700,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "0 5px",
    flexShrink: 0,
    lineHeight: 1,
  },
  cog: {
    color: "var(--text-secondary)",
    fontSize: 18,
    cursor: "pointer",
    position: "absolute",
    right: 8,
    top: "50%",
    transform: "translateY(-50%)",
    lineHeight: 1,
  },
};
