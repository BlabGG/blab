import type { Room } from "../types";

interface Props {
  room: Room;
  isActive: boolean;
  onClick: () => void;
}

export default function RoomItem({ room, isActive, onClick }: Props) {
  return (
    <button onClick={onClick} style={{
      ...styles.item,
      background: isActive ? "var(--bg-tertiary)" : "transparent",
    }}>
      <span style={styles.icon}>{room.type === "text" ? "#" : "\uD83D\uDD0A"}</span>
      <span style={styles.name}>{room.name}</span>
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
  },
};
