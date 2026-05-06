import { lazy, Suspense } from "react";
import { redirect, useNavigate } from "react-router";
import type { MetaFunction } from "react-router";
import type { Route } from "./+types/servers.$serverId";
import { useMultiServerStore } from "../stores/multiServerStore";
import { useServerStore } from "../stores/serverStore";
import { useVoiceStore } from "../stores/voiceStore";
import { ServerApiClient, ServerNetworkError, createScopedApi } from "../services/api/client";
import type { ScopedApi } from "../services/api/client";
import { GlobalEventsService } from "../services/websocket/GlobalEventsService";
import AddServerModal from "../components/auth/AddServerModal";
import { decodeServerUrl } from "../utils/serverUrl";
import { logError } from "../utils/logger";

const loadAuthenticatedServerApp = () => import("../components/server/AuthenticatedServerApp");
const AuthenticatedServerApp = lazy(loadAuthenticatedServerApp);

export const meta: MetaFunction = () => [
  { title: "Blab App" },
  {
    name: "description",
    content: "Use Blab to join private team channels, direct messages, and voice rooms.",
  },
  { name: "robots", content: "noindex,nofollow" },
];

type ServerRouteLoaderData =
  | { kind: "auth"; serverUrl: string }
  | { kind: "unauth"; serverUrl: string; returnPath: string };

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

let activeEventsService: GlobalEventsService | null = null;
let activeApi: ScopedApi | null = null;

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

async function loadCriticalServerBootstrap(api: ScopedApi) {
  const [user, rooms, categories, serverSettings] =
    await Promise.all([
      api.getMe(),
      api.listRooms(),
      api.listCategories(),
      api.getServerSettings(),
    ]);

  return {
    user,
    rooms,
    categories,
    serverSettings,
  };
}

type ServerRooms = Awaited<ReturnType<ScopedApi["listRooms"]>>;

function voiceRoomForRequest(request: Request | undefined, rooms: ServerRooms) {
  if (!request?.url) return null;

  const url = new URL(request.url);
  const channelMatch = url.pathname.match(/\/channels\/([^/]+)/);
  if (!channelMatch) return null;

  const roomId = decodeURIComponent(channelMatch[1]);
  return (rooms ?? []).find((room) => room.id === roomId && room.type === "voice") ?? null;
}

function startInitialVoiceJoin(request: Request | undefined, rooms: ServerRooms, serverUrl: string, token: string) {
  const room = voiceRoomForRequest(request, rooms);
  if (!room) return;

  void import("../components/rooms/VoiceAwareRoomList");

  const voiceStore = useVoiceStore.getState();
  if (voiceStore.suppressedAutoJoinRoomId === room.id) return;
  if (voiceStore.voiceRoom?.id === room.id) return;

  voiceStore.joinVoice(room, serverUrl, token);
}

function hydrateDeferredServerBootstrap(api: ScopedApi, rooms: ServerRooms, serverUrl: string) {
  const store = useServerStore.getState;
  const isActiveServer = () => store().serverUrl === serverUrl;

  api.listRoles()
    .then((roles) => {
      if (isActiveServer()) store().setRoles(roles ?? []);
    })
    .catch((err) => logError("Server.bootstrap.roles", err));

  api.listEmojis()
    .then((emojis) => {
      if (isActiveServer()) store().setEmojis(emojis ?? []);
    })
    .catch((err) => logError("Server.bootstrap.emojis", err));

  api.listConversations()
    .then((conversations) => {
      if (isActiveServer()) store().setConversations(conversations ?? []);
    })
    .catch((err) => logError("Server.bootstrap.conversations", err));

  Promise.all([api.listReadPositions(), api.listMentionCounts()])
    .then(([readPositions, mentionCounts]) => {
      if (!isActiveServer()) return;
      store().setUnreadMap(readPositions ?? []);
      store().setMentionCounts(mentionCounts ?? {});
    })
    .catch((err) => logError("Server.bootstrap.unread", err));

  api.listUsers()
    .then((users) => {
      if (isActiveServer()) store().setUsers(users ?? []);
    })
    .catch((err) => logError("Server.bootstrap.users", err));

  Promise.all(
    (rooms ?? [])
      .filter((room) => room.type === "voice")
      .map(async (room) => {
        try {
          const participants = await api.listParticipants(room.id);
          if (isActiveServer()) store().setVoiceParticipants(room.id, participants);
        } catch (err) {
          logError("Server.bootstrap.voiceParticipants", err);
        }
      }),
  ).catch((err) => logError("Server.bootstrap.voiceParticipants", err));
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
    return { kind: "unauth", serverUrl, returnPath: getReturnPath(request) } satisfies ServerRouteLoaderData;
  }

  void loadAuthenticatedServerApp();

  // Switch active server in multi-server store
  if (multiStore.activeServerUrl !== serverUrl) {
    multiStore.switchServer(serverUrl);
  }

  let token = server.token;
  let client = new ServerApiClient(serverUrl, token);
  let api = createScopedApi(client);

  let bootstrap;
  try {
    bootstrap = await loadCriticalServerBootstrap(api);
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
      return { kind: "unauth", serverUrl, returnPath: getReturnPath(request) } satisfies ServerRouteLoaderData;
    }

    token = exchangedToken;
    multiStore.updateServer(serverUrl, { token });
    client = new ServerApiClient(serverUrl, token);
    api = createScopedApi(client);

    try {
      bootstrap = await loadCriticalServerBootstrap(api);
    } catch (retryErr) {
      if (isUnauthorizedError(retryErr)) {
        multiStore.updateServer(serverUrl, { token: "" });
        return { kind: "unauth", serverUrl, returnPath: getReturnPath(request) } satisfies ServerRouteLoaderData;
      }
      throw retryErr;
    }
  }

  const {
    user,
    rooms,
    categories,
    serverSettings,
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
    roles: [],
    emojis: [],
    categories: categories ?? [],
    conversations: [],
    users: [],
    serverSettings,
    readPositions: [],
    mentionCounts: {},
    permissionsHydrated: false,
  });

  startInitialVoiceJoin(request, rooms ?? [], serverUrl, token);

  // Tear down previous GlobalEventsService
  if (activeEventsService) {
    activeEventsService.destroy();
  }

  // Connect GlobalEventsService
  const eventsService = new GlobalEventsService(client, api);
  eventsService.connect();
  activeEventsService = eventsService;
  activeApi = api;

  hydrateDeferredServerBootstrap(api, rooms ?? [], serverUrl);

  return { kind: "auth", serverUrl } satisfies ServerRouteLoaderData;
}

type UnauthenticatedServerAccessProps = Omit<Extract<ServerRouteLoaderData, { kind: "unauth" }>, "kind">;

function UnauthenticatedServerAccess({ serverUrl, returnPath }: UnauthenticatedServerAccessProps) {
  const navigate = useNavigate();
  const servers = useMultiServerStore((s) => s.servers);

  return (
    <AddServerModal
      onClose={() => {
        if (servers.length > 0) navigate("/");
      }}
      isInitial={servers.length === 0}
      initialServerUrl={serverUrl}
      returnPath={returnPath}
    />
  );
}

export default function ServerRoute({ loaderData }: Route.ComponentProps) {
  const data = loaderData as ServerRouteLoaderData;

  if (data.kind === "unauth") {
    return <UnauthenticatedServerAccess serverUrl={data.serverUrl} returnPath={data.returnPath} />;
  }

  if (!activeApi) return null;

  return (
    <Suspense fallback={null}>
      <AuthenticatedServerApp
        serverUrl={data.serverUrl}
        api={activeApi}
        eventsService={activeEventsService}
        onClearActiveServer={() => {
          activeEventsService = null;
          activeApi = null;
        }}
      />
    </Suspense>
  );
}
