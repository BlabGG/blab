import { lazy, Suspense } from "react";
import { redirect, useNavigate } from "react-router";
import type { Route } from "./+types/servers.$serverId";
import { useMultiServerStore } from "../stores/multiServerStore";
import { useServerStore } from "../stores/serverStore";
import { ServerApiClient, ServerNetworkError, createScopedApi } from "../services/api/client";
import type { ScopedApi } from "../services/api/client";
import { GlobalEventsService } from "../services/websocket/GlobalEventsService";
import AddServerModal from "../components/auth/AddServerModal";
import { decodeServerUrl } from "../utils/serverUrl";

const AuthenticatedServerApp = lazy(() => import("../components/server/AuthenticatedServerApp"));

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
    return { kind: "unauth", serverUrl, returnPath: getReturnPath(request) } satisfies ServerRouteLoaderData;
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
      return { kind: "unauth", serverUrl, returnPath: getReturnPath(request) } satisfies ServerRouteLoaderData;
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
        return { kind: "unauth", serverUrl, returnPath: getReturnPath(request) } satisfies ServerRouteLoaderData;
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
