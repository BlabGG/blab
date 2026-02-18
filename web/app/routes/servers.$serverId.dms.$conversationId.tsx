import { useOutletContext } from "react-router";
import type { Route } from "./+types/servers.$serverId.dms.$conversationId";
import { useServerStore } from "../stores/serverStore";
import type { ScopedApi } from "../services/api/client";
import type { GlobalEventsService } from "../services/websocket/GlobalEventsService";
import TextRoomView from "../components/messages/TextRoomView";

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  const conversation = useServerStore.getState().conversations.find(
    (c) => c.room.id === params.conversationId,
  );
  if (!conversation) throw new Response("Not found", { status: 404 });

  return { room: conversation.room, conversation };
}

export default function DMRoute({ loaderData }: Route.ComponentProps) {
  const { room, conversation } = loaderData;
  const { api, eventsService } = useOutletContext<{ api: ScopedApi; serverUrl: string; eventsService: GlobalEventsService | null }>();
  const currentUserId = useServerStore((s) => s.user?.id) ?? "";

  return <TextRoomView room={room} api={api} eventsService={eventsService} currentUserId={currentUserId} conversation={conversation} />;
}
