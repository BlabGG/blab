import { useNavigate, useParams } from "react-router";
import type { Route } from "./+types/servers.$serverId.channels.$roomId.settings";
import { useServerStore } from "../stores/serverStore";
import RoomSettings from "../components/settings/RoomSettings";
import { getActiveApi } from "./servers.$serverId";

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  const room = useServerStore.getState().rooms.find((r) => r.id === params.roomId);
  if (!room) throw new Response("Not found", { status: 404 });
  return { room };
}

export default function ChannelSettingsRoute({ loaderData }: Route.ComponentProps) {
  const { room } = loaderData;
  const navigate = useNavigate();
  const params = useParams();
  const api = getActiveApi()!;
  const categories = useServerStore((s) => s.categories);

  const assignableCategories = categories.filter((c) => !c.isSystem || c.id !== "cat_dm");

  const handleClose = () => {
    navigate(`/servers/${params.serverId}/channels/${params.roomId}`);
  };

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
