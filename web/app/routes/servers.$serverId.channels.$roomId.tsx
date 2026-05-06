import { lazy, Suspense, useCallback, useEffect } from "react";
import { useNavigate, useOutletContext, useParams } from "react-router";
import { useServerStore } from "../stores/serverStore";
import { useVoiceStore } from "../stores/voiceStore";
import type { ScopedApi } from "../services/api/client";
import type { GlobalEventsService } from "../services/websocket/GlobalEventsService";
import type { User } from "../types";
import { logError } from "../utils/logger";

const TextRoomView = lazy(() => import("../components/messages/TextRoomView"));
const VoiceRoomView = lazy(() => import("../components/voice/VoiceRoomView"));

export default function ChannelRoute() {
  const navigate = useNavigate();
  const params = useParams();
  const { api } = useOutletContext<{ api: ScopedApi; serverUrl: string; eventsService: GlobalEventsService | null }>();
  const room = useServerStore((s) => s.rooms.find((r) => r.id === params.roomId));
  const currentUserId = useServerStore((s) => s.user?.id) ?? "";
  const currentUsername = useServerStore((s) => s.user?.username) ?? "";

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
      logError("ChannelRoute.sendMessage", e);
    }
  }, [api, navigate, params.serverId, currentUserId]);

  // Auto-join voice room
  useEffect(() => {
    if (!room || room.type !== "voice") return;
    const voiceStore = useVoiceStore.getState();
    if (voiceStore.suppressedAutoJoinRoomId === room.id) return;
    const serverStore = useServerStore.getState();
    if (voiceStore.voiceRoom?.id !== room.id) {
      voiceStore.joinVoice(room, serverStore.serverUrl, serverStore.token);
    }
  }, [room]);

  useEffect(() => {
    if (!room || room.type !== "voice") {
      useVoiceStore.getState().clearAutoJoinSuppression();
    }
  }, [room]);

  const handleLeaveVoice = useCallback(async () => {
    if (room && currentUsername) {
      useServerStore.getState().removeVoiceParticipant(room.id, currentUsername);
    }
    if (room) {
      useVoiceStore.getState().suppressAutoJoin(room.id);
    }
    const leavePromise = useVoiceStore.getState().leaveVoice();
    navigate(`/servers/${params.serverId}`);
    await leavePromise;
  }, [currentUsername, navigate, params.serverId, room]);

  if (!room) return null;

  if (room.type === "voice") {
    return (
      <Suspense fallback={null}>
        <VoiceRoomView
          room={room}
          onLeave={handleLeaveVoice}
        />
      </Suspense>
    );
  }

  return (
    <Suspense fallback={null}>
      <TextRoomView room={room} api={api} currentUserId={currentUserId} onSendMessage={handleSendMessage} onChannelClick={handleChannelClick} />
    </Suspense>
  );
}
