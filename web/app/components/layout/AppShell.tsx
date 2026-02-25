import { useState, useRef, useEffect, useCallback } from "react";
import { useNavigate, useParams, useLocation } from "react-router";
import { ChevronDownIcon, Bars3Icon } from "@heroicons/react/24/outline";
import type { Category, User } from "../../types";
import type { ScopedApi } from "../../services/api/client";
import { useServerStore } from "../../stores/serverStore";
import { useUIStore } from "../../stores/uiStore";
import { useVoiceStore } from "../../stores/voiceStore";
import { isElectron } from "../../platform";
import { getUserDisplayRole } from "../../utils/roleDisplay";
import { haptic } from "../../utils/haptic";
import { logError } from "../../utils/logger";
import { backdrop as sharedBackdrop, hamburgerBtn } from "../../styles/shared";
import useSwipeDrawer from "../../hooks/useSwipeDrawer";
import { useTabTitle } from "../../hooks/useTabTitle";
import ServerList from "./ServerList";
import RoomList from "../rooms/RoomList";
import MemberList from "./MemberList";
import Avatar from "../shared/Avatar";
import AvatarUploadModal from "../shared/AvatarUploadModal";
import CreateCategoryModal from "../shared/CreateCategoryModal";
import CreateRoomForm from "../shared/CreateRoomForm";
import CategorySettings from "../settings/CategorySettings";
import UpdateBanner from "../shared/UpdateBanner";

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
  children: React.ReactNode;
  api: ScopedApi;
  onLogout: () => void;
  onAddServer: () => void;
}

export default function AppShell({ children, api, onLogout, onAddServer }: Props) {
  const navigate = useNavigate();
  const params = useParams();
  const location = useLocation();

  const user = useServerStore((s) => s.user);
  const serverName = useServerStore((s) => s.serverSettings.serverName);
  const permissions = useServerStore((s) => s.permissions);
  const rooms = useServerStore((s) => s.rooms);
  const conversations = useServerStore((s) => s.conversations);
  const categories = useServerStore((s) => s.categories);

  const isMobile = useUIStore((s) => s.isMobile);
  const sidebarOpen = useUIStore((s) => s.sidebarOpen);
  const openSidebar = useUIStore((s) => s.openSidebar);
  const closeSidebar = useUIStore((s) => s.closeSidebar);
  const toggleSidebar = useUIStore((s) => s.toggleSidebar);
  const membersOpen = useUIStore((s) => s.membersOpen);
  const membersWide = useUIStore((s) => s.membersWide);
  const openMembers = useUIStore((s) => s.openMembers);
  const closeMembers = useUIStore((s) => s.closeMembers);
  const toggleMembers = useUIStore((s) => s.toggleMembers);
  const showCreateCategory = useUIStore((s) => s.showCreateCategory);
  const setShowCreateCategory = useUIStore((s) => s.setShowCreateCategory);
  const showCreateChannel = useUIStore((s) => s.showCreateChannel);
  const setShowCreateChannel = useUIStore((s) => s.setShowCreateChannel);
  const showAvatarModal = useUIStore((s) => s.showAvatarModal);
  const setShowAvatarModal = useUIStore((s) => s.setShowAvatarModal);

  const leaveVoice = useVoiceStore((s) => s.leaveVoice);

  const [showServerMenu, setShowServerMenu] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const serverMenuRef = useRef<HTMLDivElement>(null);
  const layoutRef = useRef<HTMLDivElement>(null);

  // Derive current room ID from URL
  const currentRoomId = (() => {
    const path = location.pathname;
    const channelMatch = path.match(/\/channels\/([^/]+)/);
    if (channelMatch) return channelMatch[1];
    const dmMatch = path.match(/\/dms\/([^/]+)/);
    if (dmMatch) return dmMatch[1];
    return null;
  })();

  const currentRoom = rooms.find((r) => r.id === currentRoomId) ?? null;
  useTabTitle({ currentRoom, conversations, userId: user?.id ?? "" });

  const mobileSidebarWidth = 320;
  const mobileServerRailWidth = 60;
  const isStandalone = useIsStandalone();
  const safeBottom = isStandalone ? "0px" : "env(safe-area-inset-bottom)";
  const safeTop = isElectron ? "0px" : "env(safe-area-inset-top)";

  const userDisplay = user ? getUserDisplayRole(user) : {};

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
    isOpen: membersOpen,
    onOpen: () => { openMembers(); haptic("light"); },
    onClose: closeMembers,
    drawerWidth: 260,
    enabled: !membersWide,
  });

  // Close mobile sidebar when route changes
  useEffect(() => {
    if (isMobile) closeSidebar();
  }, [location.pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-close members drawer when screen becomes wide
  useEffect(() => {
    if (membersWide) closeMembers();
  }, [membersWide]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (serverMenuRef.current && !serverMenuRef.current.contains(e.target as Node)) {
        setShowServerMenu(false);
      }
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  const navigateToRoom = useCallback((room: { id: string; type: string }) => {
    if (room.type === "dm") {
      navigate(`/servers/${params.serverId}/dms/${room.id}`);
    } else {
      navigate(`/servers/${params.serverId}/channels/${room.id}`);
    }
  }, [navigate, params.serverId]);

  const handleOpenSettings = useCallback((room: { id: string }) => {
    navigate(`/servers/${params.serverId}/channels/${room.id}/settings`);
  }, [navigate, params.serverId]);

  const handleOpenServerSettings = useCallback(() => {
    setShowServerMenu(false);
    navigate(`/servers/${params.serverId}/settings`);
  }, [navigate, params.serverId]);

  const handleOpenRolesSettings = useCallback(() => {
    setShowServerMenu(false);
    navigate(`/servers/${params.serverId}/settings/roles`);
  }, [navigate, params.serverId]);

  const handleSendMessage = useCallback(async (target: User) => {
    try {
      const conv = await api.findOrCreateConversation([user!.id, target.id]);
      if (conv.created) {
        useServerStore.getState().addConversation(conv);
      }
      navigate(`/servers/${params.serverId}/dms/${conv.room.id}`);
    } catch (e) {
      logError("AppShell.sendMessage", e);
    }
  }, [api, navigate, params.serverId, user]);

  const assignableCategories = categories.filter((c) => !c.isSystem);

  if (!user) return null;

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
            width: 16, height: 16, color: "var(--text-secondary)",
            transition: "transform var(--motion-fast) var(--ease-standard)",
            transform: showServerMenu ? "rotate(180deg)" : "rotate(0deg)",
          }} />
        </button>
        {showServerMenu && (
          <div style={styles.serverMenu}>
            {permissions.manageServerSettings && (
              <button className="ui-list-item" onClick={handleOpenServerSettings} style={styles.serverMenuItem}>
                Server Settings
              </button>
            )}
            {permissions.manageRoles && (
              <button className="ui-list-item" onClick={handleOpenRolesSettings} style={styles.serverMenuItem}>
                Roles
              </button>
            )}
            {permissions.manageChannels && (
              <button className="ui-list-item" onClick={() => { setShowServerMenu(false); setShowCreateCategory(true); }} style={styles.serverMenuItem}>
                Create Category
              </button>
            )}
            {permissions.manageChannels && (
              <button className="ui-list-item" onClick={() => { setShowServerMenu(false); setShowCreateChannel(true); }} style={styles.serverMenuItem}>
                Create Channel
              </button>
            )}
          </div>
        )}
      </div>
      <RoomList
        currentRoomId={currentRoomId}
        onSelectRoom={navigateToRoom}
        onOpenSettings={permissions.manageChannels ? handleOpenSettings : undefined}
        onLeaveVoice={leaveVoice}
        onOpenCategorySettings={setEditingCategory}
        api={api}
      />
      <div style={styles.userPanel}>
        <button onClick={() => setShowAvatarModal(true)} style={styles.avatarBtn} title="Change avatar">
          <Avatar user={user} size={32} />
        </button>
        <button
          onClick={() => navigate(`/servers/${params.serverId}/user-settings`)}
          style={{ ...styles.usernameBtn, ...(userDisplay.color ? { color: userDisplay.color } : {}) }}
          title="User Settings"
        >
          {userDisplay.icon ? `${userDisplay.icon} ` : ""}{user.username}
        </button>
        <button onClick={onLogout} style={styles.logoutBtn}>Logout</button>
      </div>
    </>
  );

  const leftDrawerTransform = leftSwipe.isDragging
    ? `translateX(${leftSwipe.dragOffset - mobileSidebarWidth}px)`
    : sidebarOpen ? "translateX(0)" : "translateX(-100%)";
  const leftDrawerTransition = leftSwipe.isDragging ? "none" : "transform var(--motion-slow) var(--ease-standard)";
  const leftBackdropOpacity = leftSwipe.isDragging
    ? leftSwipe.backdropOpacity * 0.5
    : sidebarOpen ? 1 : 0;

  const rightDrawerTransform = rightSwipe.isDragging
    ? `translateX(${260 - rightSwipe.dragOffset}px)`
    : membersOpen ? "translateX(0)" : "translateX(100%)";
  const rightDrawerTransition = rightSwipe.isDragging ? "none" : "transform var(--motion-slow) var(--ease-standard)";
  const rightBackdropOpacity = rightSwipe.isDragging
    ? rightSwipe.backdropOpacity * 0.5
    : membersOpen ? 1 : 0;

  // Determine if we're on a room/DM route (to show room header hamburger vs standalone)
  const hasRoom = location.pathname.includes("/channels/") || location.pathname.includes("/dms/");

  return (
    <div ref={layoutRef} style={{ ...styles.layout, paddingTop: safeTop, paddingBottom: safeBottom }}>
      {!isMobile && (
        <>
          <ServerList onAddServer={onAddServer} />
          <aside style={styles.sidebar}>
            {sidebarContent}
          </aside>
        </>
      )}
      {isMobile && (
        <>
          <div
            style={{
              ...styles.sidebarBackdrop,
              opacity: leftBackdropOpacity,
              pointerEvents: sidebarOpen || leftSwipe.isDragging ? "auto" : "none",
              transition: leftSwipe.isDragging ? "none" : "opacity var(--motion-slow) var(--ease-standard)",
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
                onAddServer={() => { onAddServer(); closeSidebar(); }}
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
        {isMobile && !hasRoom && (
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
      {membersWide && (
        <aside style={styles.rightSidebar}>
          <MemberList api={api} currentUserId={user.id} onSendMessage={handleSendMessage} />
        </aside>
      )}
      {!membersWide && (
        <>
          <div
            style={{
              ...styles.backdrop,
              opacity: rightBackdropOpacity,
              pointerEvents: membersOpen || rightSwipe.isDragging ? "auto" : "none",
              transition: rightSwipe.isDragging ? "none" : "opacity var(--motion-slow) var(--ease-standard)",
            }}
            onClick={toggleMembers}
          />
          <aside
            style={{
              ...styles.drawer,
              paddingBottom: safeBottom,
              transform: rightDrawerTransform,
              transition: rightDrawerTransition,
            }}
          >
            <MemberList api={api} currentUserId={user.id} onSendMessage={handleSendMessage} />
          </aside>
        </>
      )}
      {showAvatarModal && (
        <AvatarUploadModal
          user={user}
          api={api}
          onUpdate={(u) => {
            useServerStore.getState().setUser(u);
          }}
          onClose={() => setShowAvatarModal(false)}
        />
      )}
      {showCreateCategory && (
        <CreateCategoryModal
          api={api}
          onCreated={() => setShowCreateCategory(false)}
          onClose={() => setShowCreateCategory(false)}
        />
      )}
      {showCreateChannel && (
        <CreateRoomForm
          api={api}
          categories={assignableCategories}
          onCreated={(room) => {
            useServerStore.getState().addRoom(room);
            setShowCreateChannel(false);
            navigateToRoom(room);
          }}
          onClose={() => setShowCreateChannel(false)}
        />
      )}
      <UpdateBanner />
      {editingCategory && (
        <CategorySettings
          api={api}
          category={editingCategory}
          onUpdated={(c) => {
            useServerStore.getState().updateCategory(c);
            setEditingCategory(null);
          }}
          onDeleted={() => {
            useServerStore.getState().removeCategory(editingCategory.id);
            setEditingCategory(null);
          }}
          onClose={() => setEditingCategory(null)}
        />
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  layout: { display: "flex", flex: 1, width: "100%", minWidth: 0, height: "100%", position: "relative", paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)", paddingLeft: "env(safe-area-inset-left)", paddingRight: "env(safe-area-inset-right)" },
  sidebar: { width: "var(--left-sidebar-width)", background: "var(--surface-1)", borderRight: "1px solid var(--border)", display: "flex", flexDirection: "column", flexShrink: 0 },
  brand: { height: "var(--panel-header-height)", padding: 0, borderBottom: "1px solid var(--border)", position: "relative", display: "flex", alignItems: "center" },
  brandBtn: { display: "flex", alignItems: "center", justifyContent: "space-between", background: "transparent", border: "none", minHeight: "var(--panel-header-height)", padding: "0 var(--space-4)", borderRadius: 0, cursor: "pointer", width: "100%" },
  logo: { fontSize: "var(--font-size-lg)", fontWeight: 650, color: "var(--text-strong)", margin: 0, lineHeight: "var(--line-height-tight)" },
  serverMenu: { position: "absolute", top: "calc(100% + var(--space-1))", left: "var(--space-2)", right: "var(--space-2)", background: "var(--surface-overlay)", border: "1px solid var(--border-strong)", borderRadius: "var(--radius-sm)", overflow: "hidden", zIndex: 10, boxShadow: "var(--shadow-2)" },
  serverMenuItem: { width: "100%", padding: "10px var(--space-3)", fontSize: "var(--font-size-md)", color: "var(--text-normal)", background: "transparent", border: "none", cursor: "pointer", textAlign: "left" },
  main: { flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" },
  userPanel: { display: "flex", alignItems: "center", gap: "var(--space-3)", padding: "10px 14px", borderTop: "1px solid var(--border)", background: "var(--surface-1)" },
  avatarBtn: { background: "none", border: "none", padding: 0, cursor: "pointer", borderRadius: "50%", flexShrink: 0 },
  usernameBtn: { flex: 1, fontSize: "var(--font-size-md)", fontWeight: 600, color: "var(--text-normal)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", background: "none", border: "none", textAlign: "left", cursor: "pointer", padding: 0 },
  logoutBtn: { background: "var(--surface-3)", color: "var(--text-muted)", border: "1px solid var(--border-strong)", padding: "5px 10px", fontSize: "var(--font-size-xs)", fontWeight: 600, flexShrink: 0 },
  rightSidebar: { width: "var(--right-sidebar-width)", background: "var(--surface-1)", borderLeft: "1px solid var(--border)", display: "flex", flexDirection: "column", flexShrink: 0 },
  backdrop: sharedBackdrop,
  drawer: { position: "fixed", top: 0, right: 0, bottom: 0, width: "var(--drawer-width)", background: "var(--surface-1)", borderLeft: "1px solid var(--border)", display: "flex", flexDirection: "column", zIndex: 101, transition: "transform var(--motion-slow) var(--ease-standard)", paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" },
  sidebarBackdrop: sharedBackdrop,
  sidebarDrawer: { position: "fixed", top: 0, left: 0, bottom: 0, width: "var(--drawer-width)", background: "var(--surface-1)", borderRight: "1px solid var(--border)", display: "flex", flexDirection: "column", zIndex: 101, transition: "transform var(--motion-slow) var(--ease-standard)", paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" },
  mobileSidebarLayout: { display: "flex", width: "100%", height: "100%", minWidth: 0 },
  mobileSidebarMain: { display: "flex", flexDirection: "column", minWidth: 0, background: "var(--surface-1)" },
  mobileHeader: { display: "flex", alignItems: "center", padding: "var(--space-3) var(--space-4)", minHeight: "var(--panel-header-height)", borderBottom: "1px solid var(--border)", background: "var(--surface-0)" },
  hamburgerBtn,
};
