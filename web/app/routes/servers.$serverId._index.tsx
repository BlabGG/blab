import { useEffect } from "react";
import { useNavigate, useParams } from "react-router";
import { useServerStore } from "../stores/serverStore";

export default function ServerIndex() {
  const navigate = useNavigate();
  const params = useParams();
  const rooms = useServerStore((s) => s.rooms);

  useEffect(() => {
    const textRooms = rooms
      .filter((r) => r.type === "text")
      .sort((a, b) => a.position - b.position);

    if (textRooms.length > 0) {
      navigate(`/servers/${params.serverId}/channels/${textRooms[0].id}`, { replace: true });
      return;
    }

    if (rooms.length > 0) {
      const sorted = [...rooms].sort((a, b) => a.position - b.position);
      navigate(`/servers/${params.serverId}/channels/${sorted[0].id}`, { replace: true });
    }
  }, [rooms, navigate, params.serverId]);

  return (
    <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <p style={{ color: "var(--text-muted)", fontSize: 16 }}>
        No channels yet. Create one to get started.
      </p>
    </div>
  );
}
