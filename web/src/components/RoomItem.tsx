import { useState } from "react";
import type { Room } from "../types";

interface Props {
  room: Room;
  isActive: boolean;
  onClick: () => void;
  onSettings: () => void;
}

export default function RoomItem({ room, isActive, onClick, onSettings }: Props) {
  const [hovered, setHovered] = useState(false);
  const [cogHovered, setCogHovered] = useState(false);

  return (
    <button
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        ...styles.item,
        background: isActive ? "var(--bg-tertiary)" : "transparent",
      }}
    >
      <span style={styles.icon}>{room.type === "text" ? "#" : "\uD83D\uDD0A"}</span>
      <span style={styles.name}>{room.name}</span>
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
