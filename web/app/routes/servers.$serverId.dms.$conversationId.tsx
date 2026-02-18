import { useOutletContext, useParams } from "react-router";
import { useServerStore } from "../stores/serverStore";
import type { ScopedApi } from "../services/api/client";
import type { GlobalEventsService } from "../services/websocket/GlobalEventsService";
import TextRoomView from "../components/messages/TextRoomView";

export default function DMRoute() {
  const params = useParams();
  const { api, eventsService } = useOutletContext<{ api: ScopedApi; serverUrl: string; eventsService: GlobalEventsService | null }>();
  const conversation = useServerStore((s) => s.conversations.find((c) => c.room.id === params.conversationId));
  const currentUserId = useServerStore((s) => s.user?.id) ?? "";

  if (!conversation) return null;

  return <TextRoomView room={conversation.room} api={api} eventsService={eventsService} currentUserId={currentUserId} conversation={conversation} />;
}
