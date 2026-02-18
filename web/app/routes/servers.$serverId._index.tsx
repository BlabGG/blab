import { redirect } from "react-router";
import type { Route } from "./+types/servers.$serverId._index";
import { useServerStore } from "../stores/serverStore";

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  const serverId = params.serverId;
  const rooms = useServerStore.getState().rooms;

  // Find first text room
  const textRooms = rooms
    .filter((r) => r.type === "text")
    .sort((a, b) => a.position - b.position);

  if (textRooms.length > 0) {
    return redirect(`/servers/${serverId}/channels/${textRooms[0].id}`);
  }

  // If no text rooms, try any room
  if (rooms.length > 0) {
    const sorted = [...rooms].sort((a, b) => a.position - b.position);
    return redirect(`/servers/${serverId}/channels/${sorted[0].id}`);
  }

  return {};
}

export default function ServerIndex() {
  return (
    <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <p style={{ color: "var(--text-muted)", fontSize: 16 }}>
        No channels yet. Create one to get started.
      </p>
    </div>
  );
}
