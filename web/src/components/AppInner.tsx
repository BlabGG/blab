import { useState, useEffect, useCallback, useRef } from "react";
import { LiveKitRoom, RoomAudioRenderer } from "@livekit/components-react";
import { AudioPresets } from "livekit-client";
import type { Room, User, ServerSettings } from "../types";
import { isElectron } from "../platform";
import { listRooms, getRoom, findOrCreateConversation, getServerSettings } from "../api/client";
import { useVoice } from "./VoiceContext";
import { useGlobalEvents } from "../contexts/GlobalEventsContext";
import Layout from "./Layout";
import VoiceRoom from "./VoiceRoom";
import TextRoom from "./TextRoom";
import RoomSettings from "./RoomSettings";
import ServerSettingsModal from "./ServerSettingsModal";
import { useUnreadTracking } from "../hooks/useUnreadTracking";
import { useDMs } from "../hooks/useDMs";
import usePushNotifications from "../hooks/usePushNotifications";
import ErrorBoundary from "./ErrorBoundary";

interface InnerProps {
  user: User;
  onLogout: () => void;
  onUserUpdate: (user: User) => void;
  onAddServer: () => void;
}

export default function AppInner({ user, onLogout, onUserUpdate, onAddServer }: InnerProps) {
  const [currentRoom, setCurrentRoom] = useState<Room | null>(null);
  const [settingsRoom, setSettingsRoom] = useState<Room | null>(null);
  const [serverSettings, setServerSettings] = useState<ServerSettings>({ serverName: "Banter", systemChannelId: "" });
  const [showServerSettings, setShowServerSettings] = useState(false);
  const { voiceRoom, token, wsUrl, joinVoice, leaveVoice, handleDisconnected } = useVoice();
  const { hasUnread, getLastReadMsgId, markRead, getMentionCount } = useUnreadTracking(currentRoom?.id, user.id);
  const { addListener } = useGlobalEvents();
  const { conversations, setConversations } = useDMs(user.id);
  const currentRoomRef = useRef(currentRoom);
  currentRoomRef.current = currentRoom;

  const [notifPermission, setNotifPermission] = useState(() =>
    "Notification" in window ? Notification.permission : "denied"
  );
  const showNotifBanner = !isElectron && notifPermission === "default" && "Notification" in window;

  usePushNotifications(notifPermission);

  // Helper to find the DM recipient for the current room
  const getDMRecipient = useCallback(
    (room: Room): User | undefined => {
      if (room.type !== "dm") return undefined;
      const conv = conversations.find((c) => c.room.id === room.id);
      return conv?.members.find((m) => m.id !== user.id) ?? conv?.members[0];
    },
    [conversations, user.id],
  );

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

  // Sync room selection with URL on mount
  useEffect(() => {
    const dmMatch = window.location.pathname.match(/^\/dm\/(.+)$/);
    if (dmMatch) {
      const roomId = decodeURIComponent(dmMatch[1]);
      getRoom(roomId)
        .then((room) => setCurrentRoom(room))
        .catch(() => {});
      return;
    }

    listRooms()
      .then((rooms) => {
        const match = window.location.pathname.match(/^\/channels\/(.+)$/);
        const name = match ? decodeURIComponent(match[1]) : null;
        const target = name ? rooms.find((r) => r.name === name) : null;
        if (target) {
          setCurrentRoom(target);
        } else {
          const firstText = rooms.find((r) => r.type === "text");
          if (firstText) {
            setCurrentRoom(firstText);
            history.replaceState(null, "", "/channels/" + encodeURIComponent(firstText.name));
          }
        }
      })
      .catch(() => {});
  }, []);

  // Handle browser back/forward navigation
  useEffect(() => {
    const handlePopState = () => {
      const dmMatch = window.location.pathname.match(/^\/dm\/(.+)$/);
      if (dmMatch) {
        const roomId = decodeURIComponent(dmMatch[1]);
        getRoom(roomId)
          .then((room) => setCurrentRoom(room))
          .catch(() => {});
        return;
      }

      const match = window.location.pathname.match(/^\/channels\/(.+)$/);
      const name = match ? decodeURIComponent(match[1]) : null;
      if (name) {
        listRooms().then((rooms) => {
          const target = rooms.find((r) => r.name === name);
          if (target) setCurrentRoom(target);
        });
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const handleEnableNotifications = async () => {
    const result = await Notification.requestPermission();
    setNotifPermission(result);
  };

  // Fetch server settings on mount
  useEffect(() => {
    getServerSettings().then(setServerSettings).catch(() => {});
  }, []);

  // Listen for server settings updates
  useEffect(() => {
    return addListener("server_settings_updated", (payload) => {
      setServerSettings(payload);
    });
  }, [addListener]);

  const handleSelectRoom = useCallback(
    (room: Room) => {
      setSettingsRoom(null);
      if (room.type === "voice") {
        if (voiceRoom?.id !== room.id) {
          joinVoice(room);
        }
      }
      setCurrentRoom(room);
      if (room.type === "dm") {
        history.pushState(null, "", "/dm/" + room.id);
      } else {
        history.pushState(null, "", "/channels/" + encodeURIComponent(room.name));
      }
    },
    [voiceRoom, joinVoice],
  );

  const handleSendDM = useCallback(
    async (targetUser: User) => {
      try {
        const { room, members } = await findOrCreateConversation([user.id, targetUser.id]);
        // Ensure conversation is in the list
        setConversations((prev) => {
          if (prev.some((c) => c.room.id === room.id)) return prev;
          return [{ room, members }, ...prev];
        });
        setCurrentRoom(room);
        history.pushState(null, "", "/dm/" + room.id);
      } catch {
        // ignore
      }
    },
    [user.id, setConversations],
  );

  const handleLeaveVoice = useCallback(() => {
    leaveVoice();
    // If currently viewing the voice room, navigate to first text channel
    if (currentRoom?.type === "voice") {
      listRooms()
        .then((rooms) => {
          const firstText = rooms.find((r) => r.type === "text");
          setCurrentRoom(firstText ?? null);
          if (firstText) {
            history.replaceState(null, "", "/channels/" + encodeURIComponent(firstText.name));
          }
        })
        .catch(() => setCurrentRoom(null));
    }
  }, [leaveVoice, currentRoom]);

  // Update browser tab title with current channel
  useEffect(() => {
    if (currentRoom) {
      if (currentRoom.type === "dm") {
        const conv = conversations.find((c) => c.room.id === currentRoom.id);
        if (conv && conv.members.length > 2) {
          const names = conv.members
            .filter((m) => m.id !== user.id)
            .map((m) => m.username)
            .join(", ");
          document.title = `${names} - Banter`;
        } else {
          const recipient = getDMRecipient(currentRoom);
          document.title = recipient ? `${recipient.username} - Banter` : "DM - Banter";
        }
      } else {
        document.title = `#${currentRoom.name} - Banter`;
      }
    } else {
      document.title = "Banter";
    }
  }, [currentRoom, getDMRecipient, conversations, user.id]);

  // App badge for unread count
  useEffect(() => {
    let total = 0;
    for (const conv of conversations) {
      if (hasUnread(conv.room.id)) total++;
    }
    if (window.electronAPI) {
      window.electronAPI.setBadgeCount(total);
    } else if ("setAppBadge" in navigator) {
      if (total > 0) (navigator as any).setAppBadge(total);
      else (navigator as any).clearAppBadge();
    }
  }, [conversations, hasUnread]);

  // Handle navigate messages from service worker notification clicks.
  // On iOS, the SW writes the target URL to a cache entry because
  // postMessage / navigate() are unreliable when the app is suspended.
  // We check the cache on visibilitychange and on SW message.
  // In Electron, navigation is handled via IPC instead.
  useEffect(() => {
    if (isElectron) {
      // Electron: listen for navigation from notification clicks via IPC
      const cleanup = window.electronAPI!.onNavigate((url) => {
        if (window.location.pathname !== url) {
          history.pushState(null, "", url);
          window.dispatchEvent(new PopStateEvent("popstate"));
        }
      });
      return cleanup;
    }

    let navigating = false;

    async function consumePendingNav() {
      if (navigating) return;
      try {
        const cache = await caches.open("sw-pending-nav");
        const resp = await cache.match("/_pending-nav");
        if (!resp) return;
        await cache.delete("/_pending-nav");
        const { url, ts } = await resp.json();
        // Ignore stale entries (> 2 minutes old)
        if (ts && Date.now() - ts > 2 * 60 * 1000) return;
        if (url && window.location.pathname !== url) {
          navigating = true;
          history.pushState(null, "", url);
          window.dispatchEvent(new PopStateEvent("popstate"));
          navigating = false;
        }
      } catch {
        // ignore
      }
    }

    // Check on visibility change (iOS: app wakes from background)
    const onVisChange = () => {
      if (document.visibilityState === "visible") consumePendingNav();
    };
    document.addEventListener("visibilitychange", onVisChange);

    // Also check on direct SW postMessage (works when app is already awake)
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === "navigate" && event.data.url) {
        // Clear the cache entry so visibilitychange doesn't double-navigate
        caches.open("sw-pending-nav").then((c) => c.delete("/_pending-nav")).catch(() => {});
        if (window.location.pathname !== event.data.url) {
          history.pushState(null, "", event.data.url);
          window.dispatchEvent(new PopStateEvent("popstate"));
        }
      }
    };
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", onMessage);
    }

    // Check immediately on mount (app may have been killed and relaunched)
    consumePendingNav();

    return () => {
      document.removeEventListener("visibilitychange", onVisChange);
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.removeEventListener("message", onMessage);
      }
    };
  }, []);

  // Desktop notifications for DMs and @mentions.
  // In Electron, we use native notifications via IPC. In the browser, both
  // new Notification() and reg.showNotification() are called because Chrome
  // inconsistently suppresses one or the other when a SW is active. The shared
  // `tag` deduplicates so only one notification appears.
  useEffect(() => {
    return addListener("new_message", (payload) => {
      const { roomId, userId, preview, mentions } = payload;
      if (currentRoomRef.current?.id === roomId) return;
      if (userId === user.id) return;

      if (isElectron) {
        const notify = (title: string, body: string, tag: string, url: string) => {
          window.electronAPI!.showNotification(title, body, { tag, url });
        };

        const dmConv = conversations.find((c) => c.room.id === roomId);
        if (dmConv) {
          const others = dmConv.members.filter((m) => m.id !== user.id);
          const senderLabel = others.map((m) => m.username).join(", ") || "someone";
          notify(
            `Message from ${senderLabel}`,
            preview || "You received a direct message",
            `dm-${roomId}`,
            `/dm/${roomId}`,
          );
          return;
        }

        if (!mentions?.includes(user.id)) return;
        listRooms().then((rooms) => {
          const room = rooms.find((r) => r.id === roomId);
          const channelName = room ? `#${room.name}` : "a channel";
          notify(
            `Mentioned in ${channelName}`,
            preview || "You were mentioned in a message",
            `mention-${roomId}`,
            `/channels/${encodeURIComponent(room?.name ?? roomId)}`,
          );
        });
        return;
      }

      if (!("Notification" in window) || Notification.permission !== "granted") return;

      const notify = (title: string, body: string, tag: string, url: string) => {
        try { new Notification(title, { body, tag }); } catch {}
        if ("serviceWorker" in navigator) {
          navigator.serviceWorker.ready.then((reg) =>
            reg.showNotification(title, { body, tag, data: { url } })
          ).catch(() => {});
        }
      };

      // Check if this is a DM
      const dmConv = conversations.find((c) => c.room.id === roomId);
      if (dmConv) {
        const others = dmConv.members.filter((m) => m.id !== user.id);
        const senderLabel = others.map((m) => m.username).join(", ") || "someone";
        notify(
          `Message from ${senderLabel}`,
          preview || "You received a direct message",
          `dm-${roomId}`,
          `/dm/${roomId}`,
        );
        return;
      }

      // Regular channel mention notification
      if (!mentions?.includes(user.id)) return;
      listRooms().then((rooms) => {
        const room = rooms.find((r) => r.id === roomId);
        const channelName = room ? `#${room.name}` : "a channel";
        notify(
          `Mentioned in ${channelName}`,
          preview || "You were mentioned in a message",
          `mention-${roomId}`,
          `/channels/${encodeURIComponent(room?.name ?? roomId)}`,
        );
      });
    });
  }, [addListener, user.id, conversations]);

  const audioPreset =
    voiceRoom?.audioQuality === "low"
      ? AudioPresets.speech
      : voiceRoom?.audioQuality === "high"
        ? AudioPresets.musicHighQuality
        : AudioPresets.music;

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
          <button onClick={() => setNotifPermission("denied")} style={styles.notifDismiss}>
            &times;
          </button>
        </div>
      )}
      <Layout
        user={user}
        onLogout={onLogout}
        onUserUpdate={onUserUpdate}
        currentRoomId={currentRoom?.id ?? null}
        onSelectRoom={handleSelectRoom}
        onOpenSettings={setSettingsRoom}
        onLeaveVoice={handleLeaveVoice}
        hasUnread={hasUnread}
        getMentionCount={getMentionCount}
        onSendMessage={handleSendDM}
        conversations={conversations}
        serverName={serverSettings.serverName}
        onOpenServerSettings={() => setShowServerSettings(true)}
        onAddServer={onAddServer}
      >
        <ErrorBoundary key={currentRoom?.id ?? "empty"}>
          {settingsRoom ? (
            <RoomSettings
              key={settingsRoom.id}
              room={settingsRoom}
              onRoomUpdated={(updated) => {
                if (currentRoom?.id === updated.id) setCurrentRoom(updated);
                setSettingsRoom(null);
              }}
              onClose={() => setSettingsRoom(null)}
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
      {showServerSettings && (
        <ServerSettingsModal
          onClose={() => setShowServerSettings(false)}
          onUpdated={setServerSettings}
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
