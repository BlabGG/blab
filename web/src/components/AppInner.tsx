import { useState, useEffect, useCallback, useMemo } from "react";
import { LiveKitRoom, RoomAudioRenderer } from "@livekit/components-react";
import { AudioPresets } from "livekit-client";
import type { Room, User, ServerSettings, Category } from "../types";
import { findOrCreateConversation, getMe, getServerSettings } from "../api/client";
import { useVoice } from "./VoiceContext";
import { useGlobalEvents } from "../contexts/GlobalEventsContext";
import { AppProvider } from "../contexts/AppContext";
import Layout from "./Layout";
import VoiceRoom from "./VoiceRoom";
import TextRoom from "./TextRoom";
import RoomSettings from "./RoomSettings";
import CategorySettings from "./CategorySettings";
import CreateCategoryModal from "./CreateCategoryModal";
import CreateRoomForm from "./CreateRoomForm";
import ServerSettingsPanel from "./ServerSettingsPanel";
import RolesSettingsPanel from "./RolesSettingsPanel";
import { useUnreadTracking } from "../hooks/useUnreadTracking";
import { useDMs } from "../hooks/useDMs";
import { useNavigation } from "../hooks/useNavigation";
import { useDesktopNotifications } from "../hooks/useDesktopNotifications";
import { useTabTitle } from "../hooks/useTabTitle";
import { useAppBadge } from "../hooks/useAppBadge";
import { useRoles } from "../hooks/useRoles";
import { useCategories } from "../hooks/useCategories";
import { usePermissions } from "../hooks/usePermissions";
import ErrorBoundary from "./ErrorBoundary";
import { logError } from "../utils/logger";

interface InnerProps {
  user: User;
  onLogout: () => void;
  onUserUpdate: (user: User) => void;
  onAddServer: () => void;
}

export default function AppInner({ user, onLogout, onUserUpdate, onAddServer }: InnerProps) {
  const [serverSettings, setServerSettings] = useState<ServerSettings>({ serverName: "Banter", systemChannelId: "" });
  const { roles } = useRoles();
  const { categories, setCategories } = useCategories();
  const permissions = usePermissions(user, roles);
  const { voiceRoom, token, wsUrl, handleDisconnected } = useVoice();
  const { conversations, setConversations } = useDMs(user.id);

  const {
    currentRoom, settingsRoom, setSettingsRoom,
    settingsView, setSettingsView,
    currentRoomRef, navigateToRoom, navigateToDM, handleLeaveVoice,
  } = useNavigation();

  const [settingsCategory, setSettingsCategory] = useState<Category | null>(null);
  const [showCreateCategory, setShowCreateCategory] = useState(false);
  const [showCreateChannel, setShowCreateChannel] = useState(false);

  const { hasUnread, getLastReadMsgId, markRead, getMentionCount } = useUnreadTracking(currentRoom?.id, user.id);
  const { addListener } = useGlobalEvents();

  const getDMRecipient = useTabTitle({ currentRoom, conversations, userId: user.id });
  useAppBadge(conversations, hasUnread);

  const { showNotifBanner, handleEnableNotifications, dismissNotifBanner } = useDesktopNotifications({
    userId: user.id,
    currentRoomRef,
    conversations,
  });

  const currentConversation = currentRoom?.type === "dm"
    ? conversations.find((c) => c.room.id === currentRoom.id)
    : undefined;

  const handleMembersUpdated = useCallback(
    (updated: { room: Room; members: User[] }) => {
      setConversations((prev) =>
        prev.map((c) => (c.room.id === updated.room.id ? updated : c))
      );
    },
    [setConversations],
  );

  // Fetch server settings on mount
  useEffect(() => {
    getServerSettings().then(setServerSettings).catch((e) => logError("AppInner.getServerSettings", e));
  }, []);

  // Listen for server settings updates
  useEffect(() => {
    return addListener("server_settings_updated", (payload) => {
      setServerSettings(payload);
    });
  }, [addListener]);

  // Refresh current user when roles change
  useEffect(() => {
    const refresh = () => {
      getMe().then(onUserUpdate).catch((e) => logError("AppInner.refreshUser", e));
    };
    const unsubs = [
      addListener("role_updated", refresh),
      addListener("role_member_added", refresh),
      addListener("role_member_removed", refresh),
    ];
    return () => unsubs.forEach((u) => u());
  }, [addListener, onUserUpdate]);

  const handleSendDM = useCallback(
    async (targetUser: User) => {
      try {
        const { room, members } = await findOrCreateConversation([user.id, targetUser.id]);
        setConversations((prev) => {
          if (prev.some((c) => c.room.id === room.id)) return prev;
          return [{ room, members }, ...prev];
        });
        navigateToDM(room);
      } catch {
        // ignore
      }
    },
    [user.id, setConversations, navigateToDM],
  );

  const openServerSettings = useCallback(() => setSettingsView("serverSettings"), [setSettingsView]);
  const openRolesSettings = useCallback(() => setSettingsView("rolesSettings"), [setSettingsView]);
  const openCategorySettings = useCallback((category: Category) => {
    setSettingsRoom(null);
    setSettingsCategory(category);
    setSettingsView(null);
  }, [setSettingsRoom, setSettingsView]);
  const openCreateCategory = useCallback(() => setShowCreateCategory(true), []);
  const openCreateChannel = useCallback(() => setShowCreateChannel(true), []);

  const appContextValue = useMemo(() => ({
    user,
    currentRoomId: currentRoom?.id ?? null,
    onSelectRoom: navigateToRoom,
    onOpenSettings: setSettingsRoom,
    onLeaveVoice: handleLeaveVoice,
    hasUnread,
    getMentionCount,
    onSendMessage: handleSendDM,
    conversations,
    serverName: serverSettings.serverName,
    onOpenServerSettings: openServerSettings,
    onLogout,
    onUserUpdate,
    onAddServer,
    roles,
    permissions,
    onOpenRolesSettings: openRolesSettings,
    categories,
    onOpenCategorySettings: openCategorySettings,
    onOpenCreateCategory: openCreateCategory,
    onOpenCreateChannel: openCreateChannel,
  }), [
    user, currentRoom?.id, navigateToRoom, setSettingsRoom, handleLeaveVoice,
    hasUnread, getMentionCount, handleSendDM, conversations,
    serverSettings.serverName, openServerSettings, onLogout, onUserUpdate, onAddServer,
    roles, permissions, openRolesSettings, categories, openCategorySettings, openCreateCategory,
    openCreateChannel,
  ]);

  const audioPreset =
    voiceRoom?.audioQuality === "low"
      ? AudioPresets.speech
      : voiceRoom?.audioQuality === "high"
        ? AudioPresets.musicHighQuality
        : AudioPresets.music;

  // Non-system non-DM categories for RoomSettings picker
  const assignableCategories = categories.filter((c) => !c.isSystem || c.id !== "cat_dm");

  return (
    <LiveKitRoom
      serverUrl={wsUrl ?? undefined}
      token={token ?? undefined}
      connect={!!token && !!wsUrl}
      audio={true}
      video={false}
      options={{ webAudioMix: true, publishDefaults: { audioPreset } }}
      style={{ display: "contents" }}
      onDisconnected={handleDisconnected}
      onError={(err) => console.error("[LiveKit] error:", err)}
    >
      <RoomAudioRenderer />
      {showNotifBanner && (
        <div style={styles.notifBanner}>
          <span>Enable notifications to know when you get messages</span>
          <button onClick={handleEnableNotifications} style={styles.notifBtn}>
            Enable
          </button>
          <button onClick={dismissNotifBanner} style={styles.notifDismiss}>
            &times;
          </button>
        </div>
      )}
      <AppProvider value={appContextValue}>
      <Layout>
        <ErrorBoundary key={settingsRoom?.id ?? settingsCategory?.id ?? settingsView ?? currentRoom?.id ?? "empty"}>
          {settingsRoom ? (
            <RoomSettings
              key={settingsRoom.id}
              room={settingsRoom}
              categories={assignableCategories}
              onRoomUpdated={() => {
                setSettingsRoom(null);
              }}
              onClose={() => setSettingsRoom(null)}
            />
          ) : settingsCategory ? (
            <CategorySettings
              key={settingsCategory.id}
              category={settingsCategory}
              onUpdated={(updated) => {
                setCategories((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
                setSettingsCategory(null);
              }}
              onDeleted={() => setSettingsCategory(null)}
              onClose={() => setSettingsCategory(null)}
            />
          ) : settingsView === "serverSettings" ? (
            <ServerSettingsPanel
              onClose={() => setSettingsView(null)}
              onUpdated={setServerSettings}
            />
          ) : settingsView === "rolesSettings" ? (
            <RolesSettingsPanel
              onClose={() => setSettingsView(null)}
            />
          ) : currentRoom ? (
            currentRoom.type === "voice" ? (
              <VoiceRoom
                key={currentRoom.id}
                room={currentRoom}
                onLeave={handleLeaveVoice}
              />
            ) : (
              <TextRoom
                key={currentRoom.id}
                room={currentRoom}
                lastReadMsgId={getLastReadMsgId(currentRoom.id)}
                onMarkRead={markRead}
                currentUserId={user.id}
                dmRecipient={getDMRecipient(currentRoom)}
                onSendMessage={handleSendDM}
                conversation={currentConversation}
                onMembersUpdated={handleMembersUpdated}
              />
            )
          ) : (
            <div style={styles.empty}>
              <p style={styles.emptyText}>Select a channel to get started</p>
            </div>
          )}
        </ErrorBoundary>
      </Layout>
      </AppProvider>
      {showCreateCategory && (
        <CreateCategoryModal
          onCreated={() => {
            setShowCreateCategory(false);
          }}
          onClose={() => setShowCreateCategory(false)}
        />
      )}
      {showCreateChannel && (
        <CreateRoomForm
          categories={assignableCategories}
          onCreated={(room) => {
            setShowCreateChannel(false);
            navigateToRoom(room);
          }}
          onClose={() => setShowCreateChannel(false)}
        />
      )}
    </LiveKitRoom>
  );
}

const styles: Record<string, React.CSSProperties> = {
  empty: {
    flex: 1,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  emptyText: {
    color: "var(--text-muted)",
    fontSize: 16,
  },
  notifBanner: {
    position: "fixed",
    top: 0,
    left: 0,
    right: 0,
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "10px 16px",
    paddingTop: "calc(env(safe-area-inset-top) + 10px)",
    background: "var(--surface-overlay)",
    borderBottom: "1px solid var(--border-strong)",
    color: "var(--text-normal)",
    fontSize: 13,
    zIndex: 200,
  },
  notifBtn: {
    marginLeft: "auto",
    background: "var(--accent)",
    color: "#fff",
    border: "1px solid transparent",
    padding: "5px 12px",
    fontSize: 13,
    fontWeight: 600,
    borderRadius: "var(--radius-sm)",
    flexShrink: 0,
  },
  notifDismiss: {
    background: "none",
    color: "var(--text-muted)",
    padding: "2px 6px",
    fontSize: 18,
    lineHeight: 1,
    flexShrink: 0,
  },
};
