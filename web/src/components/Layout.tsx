import type { Room, User } from "../types";
import { logout } from "../api/client";
import RoomList from "./RoomList";
import MemberList from "./MemberList";
import { MembersDrawerProvider, useMembersDrawer } from "./MembersDrawerContext";

interface Props {
  user: User;
  onLogout: () => void;
  currentRoomId: string | null;
  onSelectRoom: (room: Room) => void;
  onOpenSettings: (room: Room) => void;
  children: React.ReactNode;
}

export default function Layout(props: Props) {
  return (
    <MembersDrawerProvider>
      <LayoutInner {...props} />
    </MembersDrawerProvider>
  );
}

function LayoutInner({
  user,
  onLogout,
  currentRoomId,
  onSelectRoom,
  onOpenSettings,
  children,
}: Props) {
  const { open, toggle, wide } = useMembersDrawer();

  const handleLogout = async () => {
    try {
      await logout();
    } catch {
      // ignore
    }
    onLogout();
  };

  return (
    <div style={styles.layout}>
      <aside style={styles.sidebar}>
        <div style={styles.brand}>
          <h1 style={styles.logo}>Banter</h1>
        </div>
        <RoomList currentRoomId={currentRoomId} onSelectRoom={onSelectRoom} onOpenSettings={onOpenSettings} />
        <div style={styles.userPanel}>
          <div style={styles.avatar}>
            {user.username.charAt(0).toUpperCase()}
          </div>
          <span style={styles.username}>{user.username}</span>
          <button onClick={handleLogout} style={styles.logoutBtn}>
            Logout
          </button>
        </div>
      </aside>
      <main style={styles.main}>{children}</main>
      {wide && (
        <aside style={styles.rightSidebar}>
          <MemberList />
        </aside>
      )}
      {!wide && open && (
        <>
          <div style={styles.backdrop} onClick={toggle} />
          <aside style={styles.drawer}>
            <MemberList />
          </aside>
        </>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  layout: {
    display: "flex",
    height: "100vh",
    position: "relative",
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
  userPanel: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "12px 16px",
    borderTop: "1px solid var(--border)",
  },
  avatar: {
    width: 32,
    height: 32,
    borderRadius: "50%",
    background: "var(--accent)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontWeight: 700,
    fontSize: 14,
    flexShrink: 0,
  },
  username: {
    flex: 1,
    fontSize: 14,
    fontWeight: 500,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  logoutBtn: {
    background: "var(--bg-tertiary)",
    color: "var(--text-secondary)",
    padding: "4px 10px",
    fontSize: 12,
    flexShrink: 0,
  },
  rightSidebar: {
    width: 220,
    background: "var(--bg-secondary)",
    borderLeft: "1px solid var(--border)",
    display: "flex",
    flexDirection: "column",
    flexShrink: 0,
  },
  backdrop: {
    position: "fixed",
    inset: 0,
    background: "rgba(0, 0, 0, 0.5)",
    zIndex: 100,
  },
  drawer: {
    position: "fixed",
    top: 0,
    right: 0,
    bottom: 0,
    width: 260,
    background: "var(--bg-secondary)",
    borderLeft: "1px solid var(--border)",
    display: "flex",
    flexDirection: "column",
    zIndex: 101,
  },
};
