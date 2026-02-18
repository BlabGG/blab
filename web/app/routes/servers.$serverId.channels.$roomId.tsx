import { useEffect } from "react";
import { useNavigate, useOutletContext, useParams } from "react-router";
import { useServerStore } from "../stores/serverStore";
import { useVoiceStore } from "../stores/voiceStore";
import type { ScopedApi } from "../services/api/client";
import type { GlobalEventsService } from "../services/websocket/GlobalEventsService";
import TextRoomView from "../components/messages/TextRoomView";
import VoiceRoomView from "../components/voice/VoiceRoomView";

export default function ChannelRoute() {
  const navigate = useNavigate();
  const params = useParams();
  const { api, eventsService } = useOutletContext<{ api: ScopedApi; serverUrl: string; eventsService: GlobalEventsService | null }>();
  const room = useServerStore((s) => s.rooms.find((r) => r.id === params.roomId));
  const currentUserId = useServerStore((s) => s.user?.id) ?? "";

  // Auto-join voice room
  useEffect(() => {
    if (!room || room.type !== "voice") return;
    const voiceStore = useVoiceStore.getState();
    const serverStore = useServerStore.getState();
    if (voiceStore.voiceRoom?.id !== room.id) {
      voiceStore.joinVoice(room, serverStore.serverUrl, serverStore.token);
    }
  }, [room]);

  if (!room) return null;

  if (room.type === "voice") {
    return (
      <VoiceRoomView
        room={room}
        onLeave={() => {
          useVoiceStore.getState().leaveVoice();
          navigate(`/servers/${params.serverId}`);
        }}
      />
    );
  }

  return <TextRoomView room={room} api={api} eventsService={eventsService} currentUserId={currentUserId} />;
}
