import type { Room } from "../types";
import { useVoice } from "./VoiceContext";
import ParticipantList from "./ParticipantList";
import ControlBar from "./ControlBar";
import { UsersIcon, Bars3Icon, SpeakerWaveIcon } from "@heroicons/react/24/outline";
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
          <button className="ui-icon-btn" onClick={toggleSidebar} style={styles.hamburgerBtn} aria-label="Open sidebar">
            <Bars3Icon style={{ width: 24, height: 24 }} />
          </button>
        )}
        <span style={styles.icon}>
          <SpeakerWaveIcon style={{ width: 18, height: 18 }} />
        </span>
        <h2 style={styles.title}>{room.name}</h2>
        {!wide && (
          <button className="ui-icon-btn" onClick={toggle} style={styles.membersBtn} aria-label="Toggle members">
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
    gap: 10,
    padding: "14px 20px",
    borderBottom: "1px solid var(--border)",
    background: "var(--surface-0)",
  },
  icon: {
    color: "var(--text-muted)",
    fontSize: 16,
    display: "inline-flex",
    alignItems: "center",
  },
  title: {
    fontSize: 17,
    fontWeight: 650,
    color: "var(--text-strong)",
  },
  hamburgerBtn: {
    background: "none",
    border: "none",
    color: "var(--text-muted)",
    padding: 5,
    display: "flex",
    cursor: "pointer",
    borderRadius: "var(--radius-sm)",
  },
  membersBtn: {
    marginLeft: "auto",
    background: "none",
    border: "none",
    color: "var(--text-muted)",
    cursor: "pointer",
    padding: 5,
    display: "flex",
    alignItems: "center",
    borderRadius: "var(--radius-sm)",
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
    padding: "9px 20px",
    borderRadius: "var(--radius-sm)",
  },
};
