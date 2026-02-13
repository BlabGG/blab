import { useState } from "react";
import type { Room, User, Conversation } from "../types";
import { logout } from "../api/client";
import RoomList from "./RoomList";
import MemberList from "./MemberList";
import Avatar from "./Avatar";
import AvatarUploadModal from "./AvatarUploadModal";
import { MembersDrawerProvider, useMembersDrawer } from "./MembersDrawerContext";

interface Props {
  user: User;
  onLogout: () => void;
  onUserUpdate: (user: User) => void;
  currentRoomId: string | null;
  onSelectRoom: (room: Room) => void;
  onOpenSettings: (room: Room) => void;
  onLeaveVoice: () => void;
  hasUnread: (roomId: string) => boolean;
  getMentionCount: (roomId: string) => number;
  onSendMessage: (user: User) => void;
  conversations: Conversation[];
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
  onUserUpdate,
  currentRoomId,
  onSelectRoom,
  onOpenSettings,
  onLeaveVoice,
  hasUnread,
  getMentionCount,
  onSendMessage,
  conversations,
  children,
}: Props) {
  const { open, toggle, wide } = useMembersDrawer();
  const [showAvatarModal, setShowAvatarModal] = useState(false);
  const [memberRefresh, setMemberRefresh] = useState(0);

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
        <RoomList currentRoomId={currentRoomId} onSelectRoom={onSelectRoom} onOpenSettings={onOpenSettings} onLeaveVoice={onLeaveVoice} hasUnread={hasUnread} getMentionCount={getMentionCount} currentUser={user} conversations={conversations} />
        <div style={styles.userPanel}>
          <button
            onClick={() => setShowAvatarModal(true)}
            style={styles.avatarBtn}
            title="Change avatar"
          >
            <Avatar user={user} size={32} />
          </button>
          <span style={styles.username}>{user.username}</span>
          <button onClick={handleLogout} style={styles.logoutBtn}>
            Logout
          </button>
        </div>
      </aside>
      <main style={styles.main}>{children}</main>
      {wide && (
        <aside style={styles.rightSidebar}>
          <MemberList refreshToken={memberRefresh} currentUserId={user.id} onSendMessage={onSendMessage} />
        </aside>
      )}
      {!wide && (
        <>
          <div
            style={{
              ...styles.backdrop,
              opacity: open ? 1 : 0,
              pointerEvents: open ? "auto" : "none",
            }}
            onClick={toggle}
          />
          <aside
            style={{
              ...styles.drawer,
              transform: open ? "translateX(0)" : "translateX(100%)",
            }}
          >
            <MemberList refreshToken={memberRefresh} currentUserId={user.id} onSendMessage={onSendMessage} />
          </aside>
        </>
      )}
      {showAvatarModal && (
        <AvatarUploadModal
          user={user}
          onUpdate={(u) => {
            onUserUpdate(u);
            setMemberRefresh((n) => n + 1);
          }}
          onClose={() => setShowAvatarModal(false)}
        />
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
  avatarBtn: {
    background: "none",
    border: "none",
    padding: 0,
    cursor: "pointer",
    borderRadius: "50%",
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
    transition: "opacity 0.25s ease",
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
    transition: "transform 0.25s ease",
  },
};
