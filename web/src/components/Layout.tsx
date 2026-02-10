import type { Room } from "../types";
import RoomList from "./RoomList";

interface Props {
  currentRoomId: string | null;
  onSelectRoom: (room: Room) => void;
  children: React.ReactNode;
}

export default function Layout({ currentRoomId, onSelectRoom, children }: Props) {
  return (
    <div style={styles.layout}>
      <aside style={styles.sidebar}>
        <div style={styles.brand}>
          <h1 style={styles.logo}>Harmony</h1>
        </div>
        <RoomList currentRoomId={currentRoomId} onSelectRoom={onSelectRoom} />
      </aside>
      <main style={styles.main}>{children}</main>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  layout: {
    display: "flex",
    height: "100vh",
  },
  sidebar: {
    width: 260,
    background: "var(--bg-secondary)",
    borderRight: "1px solid var(--border)",
    display: "flex",
    flexDirection: "column",
    flexShrink: 0,
  },
  brand: {
    padding: 16,
    borderBottom: "1px solid var(--border)",
  },
  logo: {
    fontSize: 20,
    fontWeight: 700,
    color: "var(--accent)",
  },
  main: {
    flex: 1,
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
  },
};
