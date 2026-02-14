import { useState, useRef, useEffect } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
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
  serverName: string;
  onOpenServerSettings: () => void;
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
  serverName,
  onOpenServerSettings,
  children,
}: Props) {
  const { open, toggle, wide } = useMembersDrawer();
  const [showAvatarModal, setShowAvatarModal] = useState(false);
  const [memberRefresh, setMemberRefresh] = useState(0);
  const [showServerMenu, setShowServerMenu] = useState(false);
  const serverMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (serverMenuRef.current && !serverMenuRef.current.contains(e.target as Node)) {
        setShowServerMenu(false);
      }
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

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
        <div style={styles.brand} ref={serverMenuRef}>
          <button
            onClick={() => setShowServerMenu((v) => !v)}
            style={styles.brandBtn}
          >
            <h1 style={styles.logo}>{serverName}</h1>
            <ChevronDownIcon style={{
              width: 16,
              height: 16,
              color: "var(--text-secondary)",
              transition: "transform 0.15s",
              transform: showServerMenu ? "rotate(180deg)" : "rotate(0deg)",
            }} />
          </button>
          {showServerMenu && (
            <div style={styles.serverMenu}>
              <button
                onClick={() => {
                  setShowServerMenu(false);
                  onOpenServerSettings();
                }}
                style={styles.serverMenuItem}
              >
                Server Settings
              </button>
            </div>
          )}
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
    position: "relative",
  },
  brandBtn: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    background: "none",
    border: "none",
    padding: 0,
    cursor: "pointer",
    width: "100%",
  },
  logo: {
    fontSize: 20,
    fontWeight: 700,
    color: "var(--accent)",
  },
  serverMenu: {
    position: "absolute",
    top: "calc(100% + 4px)",
    left: 8,
    right: 8,
    background: "var(--bg-primary)",
    border: "1px solid var(--border)",
    borderRadius: 6,
    overflow: "hidden",
    zIndex: 10,
  },
  serverMenuItem: {
    width: "100%",
    padding: "10px 14px",
    fontSize: 14,
    color: "var(--text-primary)",
    background: "transparent",
    border: "none",
    cursor: "pointer",
    textAlign: "left",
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
