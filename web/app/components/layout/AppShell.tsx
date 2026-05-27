import { lazy, Suspense, useState, useRef, useEffect, useCallback } from "react";
import { useNavigate, useParams, useLocation } from "react-router";
import { Bars3Icon, XMarkIcon } from "@heroicons/react/24/outline";
import type { Category, User } from "../../types";
import type { ScopedApi } from "../../services/api/client";
import { useServerStore } from "../../stores/serverStore";
import {
  LEFT_SIDEBAR_DEFAULT_WIDTH,
  LEFT_SIDEBAR_MAX_WIDTH,
  LEFT_SIDEBAR_MIN_WIDTH,
  useUIStore,
} from "../../stores/uiStore";
import { useVoiceStore } from "../../stores/voiceStore";
import type { GlobalEventsService } from "../../services/websocket/GlobalEventsService";
import { electronPlatform, isElectron } from "../../platform";
import { haptic } from "../../utils/haptic";
import { logError } from "../../utils/logger";
import { backdrop as sharedBackdrop, hamburgerBtn } from "../../styles/shared";
import useSwipeDrawer from "../../hooks/useSwipeDrawer";
import { useTabTitle } from "../../hooks/useTabTitle";
import { useDesktopNotifications } from "../../hooks/useDesktopNotifications";
import ServerList from "./ServerList";
import ServerMenu from "./ServerMenu";
import UserPanel from "./UserPanel";
import RoomList from "../rooms/RoomList";
import UpdateBanner from "../shared/UpdateBanner";

const MemberList = lazy(() => import("./MemberList"));
const AvatarUploadModal = lazy(() => import("../shared/AvatarUploadModal"));
const CreateCategoryModal = lazy(() => import("../shared/CreateCategoryModal"));
const CreateRoomForm = lazy(() => import("../shared/CreateRoomForm"));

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

function MembersFallback() {
  return (
    <div style={styles.membersFallback}>
      <div style={styles.membersFallbackLine} />
      <div style={styles.membersFallbackLine} />
      <div style={styles.membersFallbackLine} />
    </div>
  );
}

interface Props {
  children: React.ReactNode;
  api: ScopedApi;
  eventsService: GlobalEventsService | null;
  onLogout: () => void;
  onAddServer: () => void;
}

export default function AppShell({ children, api, eventsService, onLogout, onAddServer }: Props) {
  const navigate = useNavigate();
  const params = useParams();
  const location = useLocation();

  const user = useServerStore((s) => s.user);
  const serverSettings = useServerStore((s) => s.serverSettings);
  const serverName = serverSettings.serverName;
  const serverBannerUrl = serverSettings.serverBannerUrl ? api.resolveUrl(serverSettings.serverBannerUrl) : "";
  const permissions = useServerStore((s) => s.permissions);
  const rooms = useServerStore((s) => s.rooms);
  const conversations = useServerStore((s) => s.conversations);
  const categories = useServerStore((s) => s.categories);

  const isMobile = useUIStore((s) => s.isMobile);
  const sidebarOpen = useUIStore((s) => s.sidebarOpen);
  const leftSidebarWidth = useUIStore((s) => s.leftSidebarWidth);
  const setLeftSidebarWidth = useUIStore((s) => s.setLeftSidebarWidth);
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
  const voiceRoom = useVoiceStore((s) => s.voiceRoom);

  const layoutRef = useRef<HTMLDivElement>(null);
  const resizeStartRef = useRef({ x: 0, width: LEFT_SIDEBAR_DEFAULT_WIDTH });
  const [isResizingSidebar, setIsResizingSidebar] = useState(false);
  const [isSidebarResizeHandleActive, setIsSidebarResizeHandleActive] = useState(false);

  // Derive current room ID from URL
  const currentRoute = (() => {
    const path = location.pathname;
    const channelMatch = path.match(/\/channels\/([^/]+)/);
    if (channelMatch) return { type: "channel" as const, roomId: channelMatch[1] };
    const dmMatch = path.match(/\/dms\/([^/]+)/);
    if (dmMatch) return { type: "dm" as const, roomId: dmMatch[1] };
    return null;
  })();

  const currentRoomId = currentRoute?.roomId ?? null;
  const currentRoom =
    currentRoute?.type === "dm"
      ? conversations.find((c) => c.room.id === currentRoomId)?.room ?? null
      : rooms.find((r) => r.id === currentRoomId) ?? null;
  const currentUsername = user?.username ?? "";
  useTabTitle({ currentRoom, conversations, userId: user?.id ?? "" });
  const currentRoomRef = useRef(currentRoom);
  currentRoomRef.current = currentRoom;
  const {
    showNotifBanner,
    handleEnableNotifications,
    dismissNotifBanner,
  } = useDesktopNotifications({
    userId: user?.id ?? "",
    currentRoomRef,
    rooms,
    conversations,
    api,
    eventsService,
  });

  const mobileSidebarWidth = 320;
  const mobileServerRailWidth = 60;
  const isStandalone = useIsStandalone();
  const safeBottom = isStandalone ? "0px" : "env(safe-area-inset-bottom)";
  const safeTop = isElectron ? "0px" : "env(safe-area-inset-top)";
  const usesNativeTitleInset = isElectron && electronPlatform === "darwin";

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

  const navigateToRoom = useCallback((room: { id: string; type: string }) => {
    const targetPath = room.type === "dm"
      ? `/servers/${params.serverId}/dms/${room.id}`
      : `/servers/${params.serverId}/channels/${room.id}`;
    if (location.pathname === targetPath) return;
    navigate(targetPath);
  }, [location.pathname, navigate, params.serverId]);

  const handleOpenSettings = useCallback((room: { id: string }) => {
    navigate(`/servers/${params.serverId}/channels/${room.id}/settings`);
  }, [navigate, params.serverId]);

  const handleOpenCategorySettings = useCallback((category: Category) => {
    navigate(`/servers/${params.serverId}/categories/${category.id}/settings`, {
      state: { from: `${location.pathname}${location.search}${location.hash}` },
    });
  }, [location.hash, location.pathname, location.search, navigate, params.serverId]);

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

  const handleLeaveVoice = useCallback(async () => {
    const leavingRoom = voiceRoom;
    if (leavingRoom && currentUsername) {
      useServerStore.getState().removeVoiceParticipant(leavingRoom.id, currentUsername);
    }

    const isViewingVoiceRoom = currentRoute?.type === "channel" && currentRoom?.type === "voice";
    if (isViewingVoiceRoom) {
      useVoiceStore.getState().suppressAutoJoin(currentRoom.id);
      const leavePromise = leaveVoice();
      navigate(`/servers/${params.serverId}`);
      await leavePromise;
      return;
    }

    await leaveVoice();
  }, [currentRoom, currentRoute, currentUsername, leaveVoice, navigate, params.serverId, voiceRoom]);

  const handleSidebarResizeStart = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (isMobile || event.button !== 0) return;

    event.preventDefault();
    resizeStartRef.current = { x: event.clientX, width: leftSidebarWidth };
    setIsResizingSidebar(true);
  }, [isMobile, leftSidebarWidth]);

  const resizeSidebarBy = useCallback((delta: number) => {
    setLeftSidebarWidth(leftSidebarWidth + delta);
  }, [leftSidebarWidth, setLeftSidebarWidth]);

  const handleSidebarResizeKeyDown = useCallback((event: React.KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 24 : 8;

    if (event.key === "ArrowLeft") {
      event.preventDefault();
      resizeSidebarBy(-step);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      resizeSidebarBy(step);
    } else if (event.key === "Home") {
      event.preventDefault();
      setLeftSidebarWidth(LEFT_SIDEBAR_MIN_WIDTH);
    } else if (event.key === "End") {
      event.preventDefault();
      setLeftSidebarWidth(LEFT_SIDEBAR_MAX_WIDTH);
    }
  }, [resizeSidebarBy, setLeftSidebarWidth]);

  useEffect(() => {
    if (!isResizingSidebar) return;

    const originalCursor = document.body.style.cursor;
    const originalUserSelect = document.body.style.userSelect;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";

    const handlePointerMove = (event: PointerEvent) => {
      const delta = event.clientX - resizeStartRef.current.x;
      setLeftSidebarWidth(resizeStartRef.current.width + delta);
    };

    const handlePointerUp = () => {
      setIsResizingSidebar(false);
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);

    return () => {
      document.body.style.cursor = originalCursor;
      document.body.style.userSelect = originalUserSelect;
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
    };
  }, [isResizingSidebar, setLeftSidebarWidth]);

  const assignableCategories = categories.filter((c) => !c.isSystem);

  if (!user) return null;

  const sidebarContent = (
    <>
      <ServerMenu
        serverName={serverName}
        serverBannerUrl={isMobile ? "" : serverBannerUrl}
        permissions={permissions}
        onServerSettings={() => navigate(`/servers/${params.serverId}/settings`)}
        onEmojisSettings={() => navigate(`/servers/${params.serverId}/settings/emojis`)}
        onRolesSettings={() => navigate(`/servers/${params.serverId}/settings/roles`)}
        onCreateCategory={() => setShowCreateCategory(true)}
        onCreateChannel={() => setShowCreateChannel(true)}
      />
      <RoomList
        currentRoomId={currentRoomId}
        onSelectRoom={navigateToRoom}
        onOpenSettings={permissions.manageChannels ? handleOpenSettings : undefined}
        onLeaveVoice={handleLeaveVoice}
        onOpenCategorySettings={handleOpenCategorySettings}
        api={api}
      />
      <UserPanel
        user={user}
        onAvatarClick={() => setShowAvatarModal(true)}
        onSettingsClick={() => navigate(`/servers/${params.serverId}/user-settings`)}
        onLogout={onLogout}
      />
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
          <div style={styles.sidebarWrap}>
            <aside style={{ ...styles.sidebar, width: leftSidebarWidth }}>
              {sidebarContent}
            </aside>
            <div
              role="separator"
              aria-label="Resize channel sidebar"
              aria-orientation="vertical"
              aria-valuemin={LEFT_SIDEBAR_MIN_WIDTH}
              aria-valuemax={LEFT_SIDEBAR_MAX_WIDTH}
              aria-valuenow={leftSidebarWidth}
              tabIndex={0}
              onPointerDown={handleSidebarResizeStart}
              onKeyDown={handleSidebarResizeKeyDown}
              onMouseEnter={() => setIsSidebarResizeHandleActive(true)}
              onMouseLeave={() => setIsSidebarResizeHandleActive(false)}
              onFocus={() => setIsSidebarResizeHandleActive(true)}
              onBlur={() => setIsSidebarResizeHandleActive(false)}
              style={{
                ...styles.sidebarResizeHandle,
                ...(isResizingSidebar || isSidebarResizeHandleActive ? styles.sidebarResizeHandleActive : {}),
              }}
            />
          </div>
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
            ...(usesNativeTitleInset ? { paddingTop: "24px", paddingLeft: "50px" } : {}),
          }}>
            <button className="ui-icon-btn" onClick={toggleSidebar} style={styles.hamburgerBtn} aria-label="Open sidebar">
              <Bars3Icon style={{ width: 24, height: 24 }} />
            </button>
          </div>
        )}
        {children}
      </main>
      {membersWide && membersOpen && (
        <aside style={styles.rightSidebar}>
          <Suspense fallback={<MembersFallback />}>
            <MemberList api={api} currentUserId={user.id} onSendMessage={handleSendMessage} />
          </Suspense>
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
            <Suspense fallback={<MembersFallback />}>
              <MemberList api={api} currentUserId={user.id} onSendMessage={handleSendMessage} />
            </Suspense>
          </aside>
        </>
      )}
      {showAvatarModal && (
        <Suspense fallback={null}>
          <AvatarUploadModal
            user={user}
            api={api}
            onUpdate={(u) => {
              useServerStore.getState().setUser(u);
            }}
            onClose={() => setShowAvatarModal(false)}
          />
        </Suspense>
      )}
      {showCreateCategory && (
        <Suspense fallback={null}>
          <CreateCategoryModal
            api={api}
            onCreated={(category) => {
              useServerStore.getState().addCategory(category);
              setShowCreateCategory(false);
            }}
            onClose={() => setShowCreateCategory(false)}
          />
        </Suspense>
      )}
      {showCreateChannel && (
        <Suspense fallback={null}>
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
        </Suspense>
      )}
      {showNotifBanner && (
        <div style={styles.notificationBanner} role="status">
          <span style={styles.notificationText}>Enable desktop notifications for mentions and DMs.</span>
          <div style={styles.notificationActions}>
            <button className="ui-btn ui-btn-primary ui-btn-sm" onClick={handleEnableNotifications}>Enable</button>
            <button className="ui-icon-btn" onClick={dismissNotifBanner} aria-label="Dismiss notification prompt">
              <XMarkIcon style={{ width: 18, height: 18 }} />
            </button>
          </div>
        </div>
      )}
      <UpdateBanner />
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  layout: { display: "flex", flex: 1, width: "100%", minWidth: 0, height: "100%", position: "relative", background: "var(--surface-0)", paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)", paddingLeft: "env(safe-area-inset-left)", paddingRight: "env(safe-area-inset-right)" },
  sidebarWrap: { display: "flex", flexShrink: 0, position: "relative", margin: "var(--space-3) var(--space-2) var(--space-3) 0", zIndex: 1 },
  sidebar: { width: "var(--left-sidebar-width)", background: "var(--surface-1)", border: "1px solid var(--panel-border)", borderRadius: "var(--radius-lg)", boxShadow: "var(--shadow-panel)", display: "flex", flexDirection: "column", flexShrink: 0, overflow: "hidden", position: "relative", zIndex: 1 },
  sidebarResizeHandle: { position: "absolute", top: 10, right: -8, bottom: 10, width: 14, cursor: "col-resize", touchAction: "none", zIndex: 2, display: "flex", alignItems: "stretch", justifyContent: "center", outline: "none" },
  sidebarResizeHandleActive: { background: "linear-gradient(to right, transparent 6px, var(--border-strong) 6px, var(--border-strong) 7px, transparent 7px)" },
  main: { flex: 1, minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column", overflow: "hidden", background: "var(--surface-0)", position: "relative", zIndex: 0 },
  rightSidebar: { width: "var(--right-sidebar-width)", margin: "var(--space-3) var(--space-3) var(--space-3) var(--space-2)", background: "var(--surface-1)", border: "1px solid var(--panel-border)", borderRadius: "var(--radius-lg)", boxShadow: "var(--shadow-panel)", display: "flex", flexDirection: "column", flexShrink: 0, overflow: "hidden", position: "relative", zIndex: 1 },
  backdrop: sharedBackdrop,
  drawer: { position: "fixed", top: 0, right: 0, bottom: 0, width: "var(--drawer-width)", background: "var(--surface-1)", borderLeft: "1px solid var(--border)", display: "flex", flexDirection: "column", zIndex: 101, transition: "transform var(--motion-slow) var(--ease-standard)", paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" },
  sidebarBackdrop: sharedBackdrop,
  sidebarDrawer: { position: "fixed", top: 0, left: 0, bottom: 0, width: "var(--drawer-width)", background: "var(--surface-1)", borderRight: "1px solid var(--border)", display: "flex", flexDirection: "column", zIndex: 101, transition: "transform var(--motion-slow) var(--ease-standard)", paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" },
  mobileSidebarLayout: { display: "flex", width: "100%", height: "100%", minWidth: 0 },
  mobileSidebarMain: { display: "flex", flexDirection: "column", minWidth: 0, background: "var(--surface-1)" },
  mobileHeader: { display: "flex", alignItems: "center", padding: "var(--space-3) var(--space-4)", minHeight: "var(--panel-header-height)", background: "var(--surface-0)" },
  hamburgerBtn,
  membersFallback: {
    display: "flex",
    flexDirection: "column",
    gap: "var(--space-2)",
    padding: "var(--space-4)",
  },
  membersFallbackLine: {
    height: 28,
    borderRadius: "var(--radius-sm)",
    background: "var(--surface-2)",
  },
  notificationBanner: {
    position: "fixed",
    right: "var(--space-4)",
    bottom: "var(--space-4)",
    zIndex: 120,
    display: "flex",
    alignItems: "center",
    gap: "var(--space-3)",
    maxWidth: 420,
    padding: "var(--space-3)",
    background: "var(--surface-1)",
    border: "1px solid var(--panel-border)",
    borderRadius: "var(--radius-md)",
    boxShadow: "var(--shadow-panel)",
  },
  notificationText: {
    color: "var(--text-primary)",
    fontSize: "var(--font-size-sm)",
    lineHeight: 1.4,
  },
  notificationActions: {
    display: "flex",
    alignItems: "center",
    gap: "var(--space-2)",
    flexShrink: 0,
  },
};
