import { lazy, Suspense, useCallback } from "react";
import { useNavigate, useOutletContext, useParams } from "react-router";
import { useServerStore } from "../stores/serverStore";
import type { ScopedApi } from "../services/api/client";
import type { GlobalEventsService } from "../services/websocket/GlobalEventsService";
import type { User } from "../types";
import { logError } from "../utils/logger";
const TextRoomView = lazy(() => import("../components/messages/TextRoomView"));

export default function DMRoute() {
  const navigate = useNavigate();
  const params = useParams();
  const { api } = useOutletContext<{ api: ScopedApi; serverUrl: string; eventsService: GlobalEventsService | null }>();
  const conversation = useServerStore((s) => s.conversations.find((c) => c.room.id === params.conversationId));
  const currentUserId = useServerStore((s) => s.user?.id) ?? "";

  const handleChannelClick = useCallback((roomId: string) => {
    navigate(`/servers/${params.serverId}/channels/${roomId}`);
  }, [navigate, params.serverId]);

  const handleSendMessage = useCallback(async (target: User) => {
    try {
      const conv = await api.findOrCreateConversation([currentUserId, target.id]);
      if (conv.created) {
        useServerStore.getState().addConversation(conv);
      }
      navigate(`/servers/${params.serverId}/dms/${conv.room.id}`);
    } catch (e) {
      logError("DMRoute.sendMessage", e);
    }
  }, [api, navigate, params.serverId, currentUserId]);

  if (!conversation) return null;

  return (
    <Suspense fallback={null}>
      <TextRoomView room={conversation.room} api={api} currentUserId={currentUserId} onSendMessage={handleSendMessage} onChannelClick={handleChannelClick} conversation={conversation} />
    </Suspense>
  );
}
