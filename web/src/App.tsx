import { useState } from "react";
import type { Room } from "./types";
import UsernameModal from "./components/UsernameModal";
import Layout from "./components/Layout";
import VoiceRoom from "./components/VoiceRoom";

export default function App() {
  const [username, setUsername] = useState("");
  const [currentRoom, setCurrentRoom] = useState<Room | null>(null);

  if (!username) {
    return <UsernameModal onSubmit={setUsername} />;
  }

  return (
    <Layout
      currentRoomId={currentRoom?.id ?? null}
      onSelectRoom={setCurrentRoom}
    >
      {currentRoom ? (
        <VoiceRoom
          key={currentRoom.id}
          room={currentRoom}
          username={username}
          onLeave={() => setCurrentRoom(null)}
        />
      ) : (
        <div style={styles.empty}>
          <p style={styles.emptyText}>Select a voice channel to join</p>
        </div>
      )}
    </Layout>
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
    color: "var(--text-secondary)",
    fontSize: 16,
  },
};
