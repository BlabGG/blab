import type { Room } from "../types";
import { useVoice } from "./VoiceContext";
import ParticipantList from "./ParticipantList";
import ControlBar from "./ControlBar";
import { UsersIcon, Bars3Icon } from "@heroicons/react/24/outline";
import { useMembersDrawer } from "./MembersDrawerContext";
import { useSidebarDrawer } from "./SidebarDrawerContext";

interface Props {
  room: Room;
  onLeave: () => void;
}

export default function VoiceRoom({ room, onLeave }: Props) {
  const { toggle, wide } = useMembersDrawer();
  const { toggleSidebar, isMobile } = useSidebarDrawer();
  const { connecting, error } = useVoice();

  if (error) {
    return (
      <div style={styles.center}>
        <p style={{ color: "var(--danger)" }}>{error}</p>
        <button onClick={onLeave} style={styles.leaveBtn}>Back</button>
      </div>
    );
  }

  if (connecting) {
    return (
      <div style={styles.center}>
        <p>Connecting to voice...</p>
      </div>
    );
  }

  return (
    <div style={styles.room}>
      <div style={styles.header}>
        {isMobile && (
          <button onClick={toggleSidebar} style={styles.hamburgerBtn} aria-label="Open sidebar">
            <Bars3Icon style={{ width: 24, height: 24 }} />
          </button>
        )}
        <span style={styles.icon}>{"\uD83D\uDD0A"}</span>
        <h2 style={styles.title}>{room.name}</h2>
        {!wide && (
          <button onClick={toggle} style={styles.membersBtn} aria-label="Toggle members">
            <UsersIcon style={{ width: 20, height: 20 }} />
          </button>
        )}
      </div>
      <ParticipantList />
      <ControlBar onLeave={onLeave} />
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  room: {
    display: "flex",
    flexDirection: "column",
    height: "100%",
  },
  header: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "16px 24px",
    borderBottom: "1px solid var(--border)",
  },
  icon: {
    color: "var(--text-secondary)",
    fontSize: 20,
    fontWeight: 700,
  },
  title: {
    fontSize: 18,
    fontWeight: 600,
  },
  hamburgerBtn: {
    background: "none",
    border: "none",
    color: "var(--text-secondary)",
    padding: 4,
    display: "flex",
    cursor: "pointer",
  },
  membersBtn: {
    marginLeft: "auto",
    background: "none",
    border: "none",
    color: "var(--text-secondary)",
    cursor: "pointer",
    padding: 0,
    display: "flex",
    alignItems: "center",
  },
  center: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    height: "100%",
    gap: 16,
  },
  leaveBtn: {
    background: "var(--accent)",
    color: "white",
    padding: "8px 20px",
  },
};
