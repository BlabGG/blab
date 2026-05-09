import { useState } from "react";
import { Cog6ToothIcon, HashtagIcon, SpeakerWaveIcon } from "@heroicons/react/24/outline";
import type { Room } from "../../types";

interface Props {
  room: Room;
  isActive: boolean;
  hasUnread?: boolean;
  mentionCount?: number;
  onClick: () => void;
  onSettings?: () => void;
  onDragStart: (e: React.DragEvent) => void;
  onDragEnd: () => void;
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
  onDragEnd,
  onDragOver,
  onDrop,
}: Props) {
  const [hovered, setHovered] = useState(false);
  const [cogHovered, setCogHovered] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [focused, setFocused] = useState(false);

  return (
    <div
      className="ui-list-item"
      draggable
      onDragStart={(e) => {
        setIsDragging(true);
        onDragStart(e);
      }}
      onDragEnd={() => {
        setIsDragging(false);
        onDragEnd();
      }}
      onDragOver={onDragOver}
      onDrop={(e) => {
        setIsDragging(false);
        onDrop(e);
      }}
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClick();
        }
      }}
      role="button"
      tabIndex={0}
      aria-label={`Open ${room.type} channel ${room.name}`}
      style={{
        ...styles.item,
        background: isActive ? "var(--surface-3)" : hovered || focused ? "var(--surface-2)" : "transparent",
        color: isActive ? "var(--text-strong)" : "var(--text-normal)",
        opacity: isDragging ? 0.4 : 1,
      }}
    >
      <span style={styles.icon}>
        {room.type === "text" ? (
          <HashtagIcon style={{ width: 14, height: 14 }} />
        ) : (
          <SpeakerWaveIcon style={{ width: 14, height: 14 }} />
        )}
      </span>
      <span style={styles.name}>{room.name}</span>
      {!isActive && mentionCount && mentionCount > 0 ? (
        <span className="ui-badge ui-badge-danger" style={styles.mentionBadge}>{mentionCount}</span>
      ) : hasUnread && !isActive ? (
        <span style={styles.unreadDot} />
      ) : null}
      {(hovered || focused) && onSettings && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSettings();
          }}
          onMouseEnter={() => setCogHovered(true)}
          onMouseLeave={() => setCogHovered(false)}
          style={{
            ...styles.cog,
            color: cogHovered ? "var(--text-strong)" : "var(--text-muted)",
          }}
          aria-label={`Channel settings for ${room.name}`}
        >
          <Cog6ToothIcon style={{ width: 16, height: 16 }} />
        </button>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  item: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    width: "100%",
    padding: "8px 10px",
    borderRadius: "var(--radius-sm)",
    color: "var(--text-normal)",
    textAlign: "left",
    fontSize: "var(--font-size-md)",
    position: "relative",
    cursor: "pointer",
    lineHeight: "var(--line-height-base)",
  },
  icon: {
    color: "var(--text-muted)",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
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
    background: "var(--accent)",
    flexShrink: 0,
  },
  mentionBadge: {
    flexShrink: 0,
  },
  cog: {
    background: "transparent",
    border: "none",
    cursor: "pointer",
    position: "absolute",
    right: 8,
    top: "50%",
    transform: "translateY(-50%)",
    lineHeight: 1,
    padding: "var(--space-1)",
    borderRadius: "var(--radius-sm)",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
  },
};
