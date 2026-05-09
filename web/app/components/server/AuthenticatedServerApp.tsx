import { useEffect, useRef } from "react";
import { Outlet, useNavigate } from "react-router";
import type { ScopedApi } from "../../services/api/client";
import type { GlobalEventsService } from "../../services/websocket/GlobalEventsService";
import { ServerEventsManager } from "../../services/websocket/ServerEventsManager";
import { useMultiServerStore } from "../../stores/multiServerStore";
import { useServerStore } from "../../stores/serverStore";
import { useUIStore } from "../../stores/uiStore";
import { useVoiceStore } from "../../stores/voiceStore";
import { logError } from "../../utils/logger";
import AppShell from "../layout/AppShell";
import AddServerModal from "../auth/AddServerModal";
import ErrorBoundary from "../shared/ErrorBoundary";
import VoiceSessionProvider from "../voice/VoiceSessionProvider";

interface Props {
  serverUrl: string;
  api: ScopedApi;
  eventsService: GlobalEventsService | null;
  onClearActiveServer: () => void;
}

export default function AuthenticatedServerApp({
  serverUrl,
  api,
  eventsService,
  onClearActiveServer,
}: Props) {
  const navigate = useNavigate();
  const voiceRoom = useVoiceStore((s) => s.voiceRoom);
  const voiceToken = useVoiceStore((s) => s.token);
  const voiceWsUrl = useVoiceStore((s) => s.wsUrl);
  const handleConnected = useVoiceStore((s) => s.handleConnected);
  const handleDisconnected = useVoiceStore((s) => s.handleDisconnected);

  const showAddServer = useUIStore((s) => s.showAddServer);
  const setShowAddServer = useUIStore((s) => s.setShowAddServer);

  const servers = useMultiServerStore((s) => s.servers);
  const setServerUnread = useMultiServerStore((s) => s.setServerUnread);
  const activeServerUrl = useMultiServerStore((s) => s.activeServerUrl);
  const eventsManagerRef = useRef<ServerEventsManager | null>(null);

  useEffect(() => {
    if (!eventsManagerRef.current) {
      eventsManagerRef.current = new ServerEventsManager((url, hasUnread) => {
        setServerUnread(url, hasUnread);
      });
    }
    eventsManagerRef.current.sync(servers, activeServerUrl);
  }, [servers, activeServerUrl, setServerUnread]);

  useEffect(() => {
    const eventsManager = eventsManagerRef.current;
    return () => {
      eventsManager?.destroy();
    };
  }, []);

  useEffect(() => {
    const id = setInterval(async () => {
      const rooms = useServerStore.getState().rooms.filter((r) => r.type === "voice");
      for (const r of rooms) {
        try {
          const parts = await api.listParticipants(r.id);
          useServerStore.getState().setVoiceParticipants(r.id, parts);
        } catch {
          // Voice presence is opportunistic; real-time events keep the primary state fresh.
        }
      }
    }, 30000);
    return () => clearInterval(id);
  }, [api]);

  const handleLogout = () => {
    api.logout().catch((e) => logError("Server.logout", e));
    eventsService?.destroy();
    onClearActiveServer();
    useMultiServerStore.getState().removeServer(serverUrl);
    useServerStore.getState().teardown();
    useVoiceStore.getState().leaveVoice();
    navigate("/");
  };

  const appContent = (
    <>
      <ErrorBoundary>
        <AppShell
          onLogout={handleLogout}
          onAddServer={() => setShowAddServer(true)}
          api={api}
          eventsService={eventsService}
        >
          <Outlet context={{ api, serverUrl, eventsService }} />
        </AppShell>
      </ErrorBoundary>
      {showAddServer && (
        <AddServerModal onClose={() => setShowAddServer(false)} />
      )}
    </>
  );

  return (
    <VoiceSessionProvider
      token={voiceToken}
      serverUrl={voiceWsUrl}
      audioQuality={voiceRoom?.audioQuality}
      onConnected={handleConnected}
      onDisconnected={handleDisconnected}
    >
      {appContent}
    </VoiceSessionProvider>
  );
}
