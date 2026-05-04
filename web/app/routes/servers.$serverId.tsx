import { useEffect, useRef } from "react";
import { Outlet, redirect, useNavigate } from "react-router";
import type { Route } from "./+types/servers.$serverId";
import { LiveKitRoom, RoomAudioRenderer } from "@livekit/components-react";
import { AudioPresets } from "livekit-client";
import { useMultiServerStore } from "../stores/multiServerStore";
import { useServerStore } from "../stores/serverStore";
import { useVoiceStore } from "../stores/voiceStore";
import { useUIStore } from "../stores/uiStore";
import { ServerApiClient, ServerNetworkError, createScopedApi } from "../services/api/client";
import type { ScopedApi } from "../services/api/client";
import { GlobalEventsService } from "../services/websocket/GlobalEventsService";
import { ServerEventsManager } from "../services/websocket/ServerEventsManager";
import AppShell from "../components/layout/AppShell";
import AddServerModal from "../components/auth/AddServerModal";
import ErrorBoundary from "../components/shared/ErrorBoundary";
import VoiceOutputMuteSync from "../components/voice/VoiceOutputMuteSync";
import { logError } from "../utils/logger";
import { decodeServerUrl } from "../utils/serverUrl";

function isSafeInternalPath(path: string): boolean {
  if (!path.startsWith("/")) return false;
  if (path.startsWith("//")) return false;
  if (/^[a-zA-Z][a-zA-Z\d+.-]*:/.test(path)) return false;
  return true;
}

function getReturnPath(request?: Request): string {
  if (request?.url) {
    const url = new URL(request.url);
    const path = `${url.pathname}${url.search}${url.hash}`;
    if (isSafeInternalPath(path)) return path;
  }

  if (typeof window !== "undefined") {
    const path = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (isSafeInternalPath(path)) return path;
  }

  return "/";
}

function redirectToAddServerWithReturn(serverId: string, request?: Request) {
  const params = new URLSearchParams();
  params.set("server", serverId);
  params.set("redirect", getReturnPath(request));
  return redirect(`/add-server?${params.toString()}`);
}

// Module-level refs for cleanup across navigations
let activeEventsService: GlobalEventsService | null = null;
let activeApi: ScopedApi | null = null;
let eventsManager: ServerEventsManager | null = null;

function isUnauthorizedError(err: unknown): boolean {
  return err instanceof Error && err.message.startsWith("API error 401:");
}

function isNetworkError(err: unknown): boolean {
  return err instanceof ServerNetworkError;
}

async function exchangeTokenFromCookie(serverUrl: string): Promise<string | null> {
  try {
    const res = await fetch(`${serverUrl}/api/auth/token-exchange`, {
      method: "POST",
      // Allow cross-origin server URLs to include existing session cookie.
      credentials: "include",
    });
    if (!res.ok) return null;
    const data = await res.json() as { token?: string };
    return data.token ?? null;
  } catch {
    return null;
  }
}

async function loadServerBootstrap(api: ScopedApi) {
  const [user, rooms, roles, emojis, categories, conversations, readPositions, mentionCounts, serverSettings, users] =
    await Promise.all([
      api.getMe(),
      api.listRooms(),
      api.listRoles(),
      api.listEmojis(),
      api.listCategories(),
      api.listConversations(),
      api.listReadPositions(),
      api.listMentionCounts(),
      api.getServerSettings(),
      api.listUsers(),
    ]);

  return {
    user,
    rooms,
    roles,
    emojis,
    categories,
    conversations,
    readPositions,
    mentionCounts,
    serverSettings,
    users,
  };
}

export function getActiveApi(): ScopedApi | null {
  return activeApi;
}

export async function clientLoader({ params, request }: Route.ClientLoaderArgs) {
  const serverId = params.serverId;
  const serverUrl = decodeServerUrl(serverId!);
  const multiStore = useMultiServerStore.getState();
  const server = multiStore.servers.find((s) => s.url === serverUrl);

  if (!server || !server.token) {
    return redirectToAddServerWithReturn(serverId!, request);
  }

  // Switch active server in multi-server store
  if (multiStore.activeServerUrl !== serverUrl) {
    multiStore.switchServer(serverUrl);
  }

  let token = server.token;
  let client = new ServerApiClient(serverUrl, token);
  let api = createScopedApi(client);

  let bootstrap;
  try {
    bootstrap = await loadServerBootstrap(api);
  } catch (err) {
    if (isNetworkError(err)) {
      multiStore.removeServer(serverUrl);
      return redirect("/add-server");
    }

    if (!isUnauthorizedError(err)) {
      throw err;
    }

    const exchangedToken = await exchangeTokenFromCookie(serverUrl);
    if (!exchangedToken) {
      multiStore.updateServer(serverUrl, { token: "" });
      return redirectToAddServerWithReturn(serverId!, request);
    }

    token = exchangedToken;
    multiStore.updateServer(serverUrl, { token });
    client = new ServerApiClient(serverUrl, token);
    api = createScopedApi(client);

    try {
      bootstrap = await loadServerBootstrap(api);
    } catch (retryErr) {
      if (isUnauthorizedError(retryErr)) {
        multiStore.updateServer(serverUrl, { token: "" });
        return redirectToAddServerWithReturn(serverId!, request);
      }
      throw retryErr;
    }
  }

  const {
    user,
    rooms,
    roles,
    emojis,
    categories,
    conversations,
    readPositions,
    mentionCounts,
    serverSettings,
    users,
  } = bootstrap;

  // Update server info
  multiStore.updateServer(serverUrl, {
    name: serverSettings.serverName,
    username: user.username,
    userId: user.id,
    avatarUrl: user.avatarUrl,
    serverIconUrl: serverSettings.serverIconUrl,
  });

  // Seed serverStore
  useServerStore.getState().initialize({
    serverUrl,
    token,
    user,
    rooms: rooms ?? [],
    roles: roles ?? [],
    emojis: emojis ?? [],
    categories: categories ?? [],
    conversations: conversations ?? [],
    users: users ?? [],
    serverSettings,
    readPositions,
    mentionCounts,
  });

  // Tear down previous GlobalEventsService
  if (activeEventsService) {
    activeEventsService.destroy();
  }

  // Connect GlobalEventsService
  const eventsService = new GlobalEventsService(client, api);
  eventsService.connect();
  activeEventsService = eventsService;
  activeApi = api;

  // Fetch voice participants for voice rooms
  const voiceRooms = (rooms ?? []).filter((r) => r.type === "voice");
  Promise.all(
    voiceRooms.map(async (r) => {
      try {
        const parts = await api.listParticipants(r.id);
        useServerStore.getState().setVoiceParticipants(r.id, parts);
      } catch { /* ignore */ }
    }),
  );

  return { serverUrl, serverName: serverSettings.serverName };
}

export default function ServerLayout({ loaderData }: Route.ComponentProps) {
  const { serverUrl } = loaderData;
  const navigate = useNavigate();

  const voiceRoom = useVoiceStore((s) => s.voiceRoom);
  const voiceToken = useVoiceStore((s) => s.token);
  const voiceWsUrl = useVoiceStore((s) => s.wsUrl);
  const handleDisconnected = useVoiceStore((s) => s.handleDisconnected);

  const showAddServer = useUIStore((s) => s.showAddServer);
  const setShowAddServer = useUIStore((s) => s.setShowAddServer);

  const servers = useMultiServerStore((s) => s.servers);
  const setServerUnread = useMultiServerStore((s) => s.setServerUnread);

  // Background events manager for inactive servers
  const eventsManagerRef = useRef(eventsManager);
  const activeServerUrl = useMultiServerStore((s) => s.activeServerUrl);

  useEffect(() => {
    if (!eventsManagerRef.current) {
      eventsManagerRef.current = new ServerEventsManager((url, hasUnread) => {
        setServerUnread(url, hasUnread);
      });
      eventsManager = eventsManagerRef.current;
    }
    eventsManagerRef.current.sync(servers, activeServerUrl);
  }, [servers, activeServerUrl, setServerUnread]);

  // Voice participants polling (30s fallback)
  useEffect(() => {
    const api = activeApi;
    if (!api) return;
    const id = setInterval(async () => {
      const rooms = useServerStore.getState().rooms.filter((r) => r.type === "voice");
      for (const r of rooms) {
        try {
          const parts = await api.listParticipants(r.id);
          useServerStore.getState().setVoiceParticipants(r.id, parts);
        } catch { /* ignore */ }
      }
    }, 30000);
    return () => clearInterval(id);
  }, [serverUrl]);


  const handleLogout = () => {
    const api = activeApi;
    if (api) {
      api.logout().catch((e) => logError("Server.logout", e));
    }
    activeEventsService?.destroy();
    activeEventsService = null;
    activeApi = null;
    useMultiServerStore.getState().removeServer(serverUrl);
    useServerStore.getState().teardown();
    useVoiceStore.getState().leaveVoice();
    navigate("/");
  };

  const handleAddServer = () => setShowAddServer(true);

  const audioPreset =
    voiceRoom?.audioQuality === "low"
      ? AudioPresets.speech
      : voiceRoom?.audioQuality === "high"
        ? AudioPresets.musicHighQuality
        : AudioPresets.music;

  return (
    <LiveKitRoom
      serverUrl={voiceWsUrl ?? undefined}
      token={voiceToken ?? undefined}
      connect={!!voiceToken && !!voiceWsUrl}
      audio={true}
      video={false}
      options={{ webAudioMix: true, publishDefaults: { audioPreset } }}
      style={{ display: "contents" }}
      onDisconnected={handleDisconnected}
      onError={(err) => console.error("[LiveKit] error:", err)}
    >
      <RoomAudioRenderer />
      <VoiceOutputMuteSync />
      <ErrorBoundary>
        <AppShell onLogout={handleLogout} onAddServer={handleAddServer} api={activeApi!}>
          <Outlet context={{ api: activeApi!, serverUrl, eventsService: activeEventsService }} />
        </AppShell>
      </ErrorBoundary>
      {showAddServer && (
        <AddServerModal onClose={() => setShowAddServer(false)} />
      )}
    </LiveKitRoom>
  );
}
