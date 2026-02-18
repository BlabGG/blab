import { useNavigate, useOutletContext, useParams } from "react-router";
import type { Route } from "./+types/servers.$serverId.channels.$roomId";
import { useServerStore } from "../stores/serverStore";
import { useVoiceStore } from "../stores/voiceStore";
import type { ScopedApi } from "../services/api/client";
import type { GlobalEventsService } from "../services/websocket/GlobalEventsService";
import TextRoomView from "../components/messages/TextRoomView";
import VoiceRoomView from "../components/voice/VoiceRoomView";

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  const room = useServerStore.getState().rooms.find((r) => r.id === params.roomId);
  if (!room) throw new Response("Not found", { status: 404 });

  if (room.type === "voice") {
    const voiceStore = useVoiceStore.getState();
    const serverStore = useServerStore.getState();
    if (voiceStore.voiceRoom?.id !== room.id) {
      voiceStore.joinVoice(room, serverStore.serverUrl, serverStore.token);
    }
  }

  return { room };
}

export default function ChannelRoute({ loaderData }: Route.ComponentProps) {
  const { room } = loaderData;
  const navigate = useNavigate();
  const params = useParams();
  const { api, eventsService } = useOutletContext<{ api: ScopedApi; serverUrl: string; eventsService: GlobalEventsService | null }>();
  const currentUserId = useServerStore((s) => s.user?.id) ?? "";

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
