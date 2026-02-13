import { useState, useEffect, useCallback, useRef } from "react";
import { LiveKitRoom, RoomAudioRenderer } from "@livekit/components-react";
import type { Room, User } from "./types";
import { getMe, listRooms } from "./api/client";
import { VoiceProvider, useVoice } from "./components/VoiceContext";
import { GlobalEventsProvider, useGlobalEvents } from "./contexts/GlobalEventsContext";
import AuthScreen from "./components/AuthScreen";
import Layout from "./components/Layout";
import VoiceRoom from "./components/VoiceRoom";
import TextRoom from "./components/TextRoom";
import RoomSettings from "./components/RoomSettings";
import { useUnreadTracking } from "./hooks/useUnreadTracking";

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
  const { voiceRoom, token, wsUrl, joinVoice, leaveVoice, handleDisconnected } = useVoice();
  const { hasUnread, getLastReadMsgId, markRead, getMentionCount } = useUnreadTracking(currentRoom?.id, user.id);
  const { addListener } = useGlobalEvents();
  const currentRoomRef = useRef(currentRoom);
  currentRoomRef.current = currentRoom;

  // Sync room selection with URL on mount
  useEffect(() => {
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

  const handleSelectRoom = useCallback(
    (room: Room) => {
      setSettingsRoom(null);
      if (room.type === "voice") {
        if (voiceRoom?.id !== room.id) {
          joinVoice(room);
        }
      }
      setCurrentRoom(room);
      history.pushState(null, "", "/channels/" + encodeURIComponent(room.name));
    },
    [voiceRoom, joinVoice],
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
      document.title = `#${currentRoom.name} - Banter`;
    } else {
      document.title = "Banter";
    }
  }, [currentRoom]);

  // Browser notifications for mentions
  useEffect(() => {
    return addListener("new_message", (payload) => {
      const { roomId, mentions } = payload as {
        roomId: string;
        msgId: string;
        mentions?: string[];
      };
      if (!mentions?.includes(user.id)) return;
      if (currentRoomRef.current?.id === roomId) return;
      if (!("Notification" in window) || Notification.permission !== "granted") return;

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
  }, [addListener, user.id, handleSelectRoom]);

  return (
    <LiveKitRoom
      serverUrl={wsUrl ?? undefined}
      token={token ?? undefined}
      connect={!!token && !!wsUrl}
      audio={true}
      video={false}
      options={{ webAudioMix: true }}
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
            />
          )
        ) : (
          <div style={styles.empty}>
            <p style={styles.emptyText}>Select a channel to get started</p>
          </div>
        )}
      </Layout>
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
