import { useState, useEffect, useCallback, useRef } from "react";
import { LiveKitRoom, RoomAudioRenderer } from "@livekit/components-react";
import { AudioPresets } from "livekit-client";
import type { Room, User, ServerSettings } from "./types";
import { getMe, listRooms, getRoom, findOrCreateConversation, getServerSettings } from "./api/client";
import { VoiceProvider, useVoice } from "./components/VoiceContext";
import { GlobalEventsProvider, useGlobalEvents } from "./contexts/GlobalEventsContext";
import AuthScreen from "./components/AuthScreen";
import Layout from "./components/Layout";
import VoiceRoom from "./components/VoiceRoom";
import TextRoom from "./components/TextRoom";
import RoomSettings from "./components/RoomSettings";
import ServerSettingsModal from "./components/ServerSettingsModal";
import { useUnreadTracking } from "./hooks/useUnreadTracking";
import { useDMs } from "./hooks/useDMs";
import usePushNotifications from "./hooks/usePushNotifications";

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getMe()
      .then((u) => setUser(u))
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div style={styles.loading}>
        <p>Loading...</p>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onAuth={setUser} />;
  }

  return (
    <VoiceProvider>
      <GlobalEventsProvider>
        <AppInner user={user} onLogout={() => setUser(null)} onUserUpdate={setUser} />
      </GlobalEventsProvider>
    </VoiceProvider>
  );
}

interface InnerProps {
  user: User;
  onLogout: () => void;
  onUserUpdate: (user: User) => void;
}

function AppInner({ user, onLogout, onUserUpdate }: InnerProps) {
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

  usePushNotifications();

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

  // Request notification permission on mount
  useEffect(() => {
    if ("Notification" in window && Notification.permission === "default") {
      Notification.requestPermission();
    }
  }, []);

  // Fetch server settings on mount
  useEffect(() => {
    getServerSettings().then(setServerSettings).catch(() => {});
  }, []);

  // Listen for server settings updates
  useEffect(() => {
    return addListener("server_settings_updated", (payload) => {
      setServerSettings(payload as ServerSettings);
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
    if ("setAppBadge" in navigator) {
      if (total > 0) (navigator as any).setAppBadge(total);
      else (navigator as any).clearAppBadge();
    }
  }, [conversations, hasUnread]);

  // Handle navigate messages from service worker notification clicks
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const handler = (event: MessageEvent) => {
      if (event.data?.type === "navigate" && event.data.url) {
        history.pushState(null, "", event.data.url);
        window.dispatchEvent(new PopStateEvent("popstate"));
      }
    };
    navigator.serviceWorker.addEventListener("message", handler);
    return () => navigator.serviceWorker.removeEventListener("message", handler);
  }, []);

  // Browser notifications for mentions and DMs
  useEffect(() => {
    return addListener("new_message", (payload) => {
      const { roomId, mentions } = payload as {
        roomId: string;
        msgId: string;
        mentions?: string[];
      };
      if (currentRoomRef.current?.id === roomId) return;
      if (!("Notification" in window) || Notification.permission !== "granted") return;

      // Check if this is a DM
      const dmConv = conversations.find((c) => c.room.id === roomId);
      if (dmConv) {
        const others = dmConv.members.filter((m) => m.id !== user.id);
        const senderLabel = others.map((m) => m.username).join(", ") || "someone";
        const notification = new Notification(`Message from ${senderLabel}`, {
          body: "You received a direct message",
          tag: `dm-${roomId}`,
        });
        notification.onclick = () => {
          window.focus();
          handleSelectRoom(dmConv.room);
          notification.close();
        };
        return;
      }

      // Regular channel mention notification
      if (!mentions?.includes(user.id)) return;
      listRooms().then((rooms) => {
        const room = rooms.find((r) => r.id === roomId);
        const channelName = room ? `#${room.name}` : "a channel";
        const notification = new Notification(`Mentioned in ${channelName}`, {
          body: "You were mentioned in a message",
          tag: `mention-${roomId}`,
        });
        notification.onclick = () => {
          window.focus();
          if (room) handleSelectRoom(room);
          notification.close();
        };
      });
    });
  }, [addListener, user.id, handleSelectRoom, conversations]);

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
      >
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
  loading: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    height: "100vh",
    color: "var(--text-secondary)",
  },
  empty: {
    flex: 1,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  emptyText: {
    color: "var(--text-secondary)",
    fontSize: 16,
  },
};
