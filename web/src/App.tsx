import { useState, useEffect } from "react";
import type { Room, User } from "./types";
import { getMe, listRooms } from "./api/client";
import AuthScreen from "./components/AuthScreen";
import Layout from "./components/Layout";
import VoiceRoom from "./components/VoiceRoom";
import TextRoom from "./components/TextRoom";
import RoomSettings from "./components/RoomSettings";

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [currentRoom, setCurrentRoom] = useState<Room | null>(null);
  const [settingsRoom, setSettingsRoom] = useState<Room | null>(null);

  useEffect(() => {
    getMe()
      .then((u) => {
        setUser(u);
        return listRooms();
      })
      .then((rooms) => {
        const firstText = rooms.find((r) => r.type === "text");
        if (firstText) setCurrentRoom(firstText);
      })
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
    <Layout
      user={user}
      onLogout={() => setUser(null)}
      onUserUpdate={setUser}
      currentRoomId={currentRoom?.id ?? null}
      onSelectRoom={(room) => {
        setSettingsRoom(null);
        setCurrentRoom(room);
      }}
      onOpenSettings={setSettingsRoom}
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
            onLeave={() => setCurrentRoom(null)}
          />
        ) : (
          <TextRoom key={currentRoom.id} room={currentRoom} />
        )
      ) : (
        <div style={styles.empty}>
          <p style={styles.emptyText}>Select a channel to get started</p>
        </div>
      )}
    </Layout>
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
