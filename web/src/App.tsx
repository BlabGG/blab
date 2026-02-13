import { useState, useEffect, useCallback } from "react";
import { LiveKitRoom, RoomAudioRenderer } from "@livekit/components-react";
import type { Room, User } from "./types";
import { getMe, listRooms } from "./api/client";
import { VoiceProvider, useVoice } from "./components/VoiceContext";
import { GlobalEventsProvider } from "./contexts/GlobalEventsContext";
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
  const { hasUnread, getLastReadMsgId, markRead } = useUnreadTracking(currentRoom?.id);

  // Select first text channel on mount
  useEffect(() => {
    listRooms()
      .then((rooms) => {
        const firstText = rooms.find((r) => r.type === "text");
        if (firstText) setCurrentRoom(firstText);
      })
      .catch(() => {});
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
        })
        .catch(() => setCurrentRoom(null));
    }
  }, [leaveVoice, currentRoom]);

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
