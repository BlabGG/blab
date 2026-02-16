import { useState, useRef, useEffect } from "react";
import { ChevronDownIcon, Bars3Icon } from "@heroicons/react/24/outline";
import type { Room, User, Conversation } from "../types";
import { isElectron } from "../platform";
import { logout } from "../api/client";
import ServerList from "./ServerList";
import RoomList from "./RoomList";
import MemberList from "./MemberList";
import Avatar from "./Avatar";
import AvatarUploadModal from "./AvatarUploadModal";
import { MembersDrawerProvider, useMembersDrawer } from "./MembersDrawerContext";
import { SidebarDrawerProvider, useSidebarDrawer } from "./SidebarDrawerContext";
import useSwipeDrawer from "../hooks/useSwipeDrawer";
import { haptic } from "../utils/haptic";

function useIsStandalone(): boolean {
  const [standalone, setStandalone] = useState(() => {
    if (isElectron) return true;
    if ((navigator as any).standalone) return true;
    if (window.matchMedia("(display-mode: standalone)").matches) return true;
    return false;
  });
  useEffect(() => {
    if (isElectron) return;
    const mq = window.matchMedia("(display-mode: standalone)");
    const handler = (e: MediaQueryListEvent) => setStandalone(e.matches || (navigator as any).standalone);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);
  return standalone;
}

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
  onAddServer: () => void;
  children: React.ReactNode;
}

export default function Layout(props: Props) {
  return (
    <MembersDrawerProvider>
      <SidebarDrawerProvider>
        <LayoutInner {...props} />
      </SidebarDrawerProvider>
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
  onAddServer,
  children,
}: Props) {
  const { open, openMembers, closeMembers, toggle, wide } = useMembersDrawer();
  const { sidebarOpen, openSidebar, toggleSidebar, closeSidebar, isMobile } = useSidebarDrawer();
  const mobileSidebarWidth = 320;
  const mobileServerRailWidth = 60;
  const isStandalone = useIsStandalone();
  const safeBottom = isStandalone ? "0px" : "env(safe-area-inset-bottom)";
  const safeTop = isElectron ? "0px" : "env(safe-area-inset-top)";
  const [showAvatarModal, setShowAvatarModal] = useState(false);
  const [memberRefresh, setMemberRefresh] = useState(0);
  const [showServerMenu, setShowServerMenu] = useState(false);
  const serverMenuRef = useRef<HTMLDivElement>(null);
  const layoutRef = useRef<HTMLDivElement>(null);

  const leftSwipe = useSwipeDrawer(layoutRef, {
    side: "left",
    isOpen: sidebarOpen,
    onOpen: () => { openSidebar(); haptic("light"); },
    onClose: closeSidebar,
    drawerWidth: isMobile ? mobileSidebarWidth : 260,
    enabled: isMobile,
  });
  const rightSwipe = useSwipeDrawer(layoutRef, {
    side: "right",
    isOpen: open,
    onOpen: () => { openMembers(); haptic("light"); },
    onClose: closeMembers,
    drawerWidth: 260,
    enabled: !wide,
  });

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

  const handleSelectRoom = (room: Room) => {
    closeSidebar();
    onSelectRoom(room);
  };

  const sidebarContent = (
    <>
      <div style={styles.brand} ref={serverMenuRef}>
        <button
          className="ui-list-item"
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
              className="ui-list-item"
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
      <RoomList currentRoomId={currentRoomId} onSelectRoom={handleSelectRoom} onOpenSettings={onOpenSettings} onLeaveVoice={onLeaveVoice} hasUnread={hasUnread} getMentionCount={getMentionCount} currentUser={user} conversations={conversations} />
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
    </>
  );

  const leftDrawerTransform = leftSwipe.isDragging
    ? `translateX(${leftSwipe.dragOffset - mobileSidebarWidth}px)`
    : sidebarOpen ? "translateX(0)" : "translateX(-100%)";
  const leftDrawerTransition = leftSwipe.isDragging ? "none" : "transform 0.25s ease";
  const leftBackdropOpacity = leftSwipe.isDragging
    ? leftSwipe.backdropOpacity * 0.5
    : sidebarOpen ? 1 : 0;

  const rightDrawerTransform = rightSwipe.isDragging
    ? `translateX(${260 - rightSwipe.dragOffset}px)`
    : open ? "translateX(0)" : "translateX(100%)";
  const rightDrawerTransition = rightSwipe.isDragging ? "none" : "transform 0.25s ease";
  const rightBackdropOpacity = rightSwipe.isDragging
    ? rightSwipe.backdropOpacity * 0.5
    : open ? 1 : 0;

  return (
    <div ref={layoutRef} style={{ ...styles.layout, paddingTop: safeTop, paddingBottom: safeBottom }}>
      {!isMobile && (
        <aside style={styles.sidebar}>
          {sidebarContent}
        </aside>
      )}
      {isMobile && (
        <>
          <div
            style={{
              ...styles.sidebarBackdrop,
              opacity: leftBackdropOpacity,
              pointerEvents: sidebarOpen || leftSwipe.isDragging ? "auto" : "none",
              transition: leftSwipe.isDragging ? "none" : "opacity 0.25s ease",
            }}
            onClick={closeSidebar}
          />
          <aside
            style={{
              ...styles.sidebarDrawer,
              paddingBottom: safeBottom,
              width: mobileSidebarWidth,
              transform: leftDrawerTransform,
              transition: leftDrawerTransition,
            }}
          >
            <div style={styles.mobileSidebarLayout}>
              <ServerList
                onAddServer={() => {
                  onAddServer();
                  closeSidebar();
                }}
                onServerSelected={closeSidebar}
              />
              <div style={{ ...styles.mobileSidebarMain, width: mobileSidebarWidth - mobileServerRailWidth }}>
                {sidebarContent}
              </div>
            </div>
          </aside>
        </>
      )}
      <main style={styles.main}>
        {isMobile && !currentRoomId && (
          <div style={{
            ...styles.mobileHeader,
            ...(isElectron ? { paddingTop: "24px", paddingLeft: "50px" } : {}),
          }}>
            <button className="ui-icon-btn" onClick={toggleSidebar} style={styles.hamburgerBtn} aria-label="Open sidebar">
              <Bars3Icon style={{ width: 24, height: 24 }} />
            </button>
          </div>
        )}
        {children}
      </main>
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
              opacity: rightBackdropOpacity,
              pointerEvents: open || rightSwipe.isDragging ? "auto" : "none",
              transition: rightSwipe.isDragging ? "none" : "opacity 0.25s ease",
            }}
            onClick={toggle}
          />
          <aside
            style={{
              ...styles.drawer,
              paddingBottom: safeBottom,
              transform: rightDrawerTransform,
              transition: rightDrawerTransition,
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
    flex: 1,
    width: "100%",
    minWidth: 0,
    height: "100%",
    position: "relative",
    paddingTop: "env(safe-area-inset-top)",
    paddingBottom: "env(safe-area-inset-bottom)",
    paddingLeft: "env(safe-area-inset-left)",
    paddingRight: "env(safe-area-inset-right)",
  },
  sidebar: {
    width: 260,
    background: "var(--surface-1)",
    borderRight: "1px solid var(--border)",
    display: "flex",
    flexDirection: "column",
    flexShrink: 0,
  },
  brand: {
    height: "var(--panel-header-height)",
    padding: 0,
    borderBottom: "1px solid var(--border)",
    position: "relative",
    display: "flex",
    alignItems: "center",
  },
  brandBtn: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    background: "transparent",
    border: "none",
    minHeight: "var(--panel-header-height)",
    padding: "0 16px",
    borderRadius: 0,
    cursor: "pointer",
    width: "100%",
  },
  logo: {
    fontSize: 17,
    fontWeight: 650,
    color: "var(--text-strong)",
    margin: 0,
    lineHeight: 1,
  },
  serverMenu: {
    position: "absolute",
    top: "calc(100% + 4px)",
    left: 8,
    right: 8,
    background: "var(--surface-overlay)",
    border: "1px solid var(--border-strong)",
    borderRadius: "var(--radius-sm)",
    overflow: "hidden",
    zIndex: 10,
    boxShadow: "var(--shadow-2)",
  },
  serverMenuItem: {
    width: "100%",
    padding: "10px 12px",
    fontSize: 14,
    color: "var(--text-normal)",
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
    padding: "10px 14px",
    borderTop: "1px solid var(--border)",
    background: "var(--surface-1)",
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
    fontWeight: 600,
    color: "var(--text-normal)",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  logoutBtn: {
    background: "var(--surface-3)",
    color: "var(--text-muted)",
    border: "1px solid var(--border-strong)",
    padding: "5px 10px",
    fontSize: 12,
    fontWeight: 600,
    flexShrink: 0,
  },
  rightSidebar: {
    width: 220,
    background: "var(--surface-1)",
    borderLeft: "1px solid var(--border)",
    display: "flex",
    flexDirection: "column",
    flexShrink: 0,
  },
  backdrop: {
    position: "fixed",
    inset: 0,
    background: "rgba(4, 6, 14, 0.62)",
    zIndex: 100,
    transition: "opacity 0.25s ease",
  },
  drawer: {
    position: "fixed",
    top: 0,
    right: 0,
    bottom: 0,
    width: 260,
    background: "var(--surface-1)",
    borderLeft: "1px solid var(--border)",
    display: "flex",
    flexDirection: "column",
    zIndex: 101,
    transition: "transform 0.25s ease",
    paddingTop: "env(safe-area-inset-top)",
    paddingBottom: "env(safe-area-inset-bottom)",
  },
  sidebarBackdrop: {
    position: "fixed",
    inset: 0,
    background: "rgba(4, 6, 14, 0.62)",
    zIndex: 100,
    transition: "opacity 0.25s ease",
  },
  sidebarDrawer: {
    position: "fixed",
    top: 0,
    left: 0,
    bottom: 0,
    width: 260,
    background: "var(--surface-1)",
    borderRight: "1px solid var(--border)",
    display: "flex",
    flexDirection: "column",
    zIndex: 101,
    transition: "transform 0.25s ease",
    paddingTop: "env(safe-area-inset-top)",
    paddingBottom: "env(safe-area-inset-bottom)",
  },
  mobileSidebarLayout: {
    display: "flex",
    width: "100%",
    height: "100%",
    minWidth: 0,
  },
  mobileSidebarMain: {
    display: "flex",
    flexDirection: "column",
    minWidth: 0,
    background: "var(--surface-1)",
  },
  mobileHeader: {
    display: "flex",
    alignItems: "center",
    padding: "12px 16px",
    minHeight: "var(--panel-header-height)",
    borderBottom: "1px solid var(--border)",
    background: "var(--surface-0)",
  },
  hamburgerBtn: {
    background: "none",
    border: "none",
    color: "var(--text-muted)",
    padding: 6,
    display: "flex",
    cursor: "pointer",
    borderRadius: "var(--radius-sm)",
  },
};
