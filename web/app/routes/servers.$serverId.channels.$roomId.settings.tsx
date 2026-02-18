import { useNavigate, useOutletContext, useParams } from "react-router";
import { useServerStore } from "../stores/serverStore";
import RoomSettings from "../components/settings/RoomSettings";
import type { ScopedApi } from "../services/api/client";

export default function ChannelSettingsRoute() {
  const navigate = useNavigate();
  const params = useParams();
  const { api } = useOutletContext<{ api: ScopedApi }>();
  const room = useServerStore((s) => s.rooms.find((r) => r.id === params.roomId));
  const categories = useServerStore((s) => s.categories);

  const assignableCategories = categories.filter((c) => !c.isSystem || c.id !== "cat_dm");

  const handleClose = () => {
    navigate(`/servers/${params.serverId}/channels/${params.roomId}`);
  };

  if (!room) return null;

  return (
    <RoomSettings
      room={room}
      categories={assignableCategories}
      api={api}
      onRoomUpdated={handleClose}
      onClose={handleClose}
    />
  );
}
