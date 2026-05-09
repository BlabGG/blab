import type {
  Room, TokenResponse, Participant, User, Message, Reaction, RoomUnread,
  Conversation, ServerSettings, LoginResponse, Role, RolePermissions, Category, Emoji,
} from "../../types";
import { addSentryBreadcrumb, startSentrySpan } from "../../observability/sentry";

// ─── ServerApiClient (for multi-server / desktop use) ───

export class ServerNetworkError extends Error {
  readonly serverUrl: string;
  readonly originalError: unknown;

  constructor(serverUrl: string, originalError: unknown) {
    super("Server unreachable");
    this.name = "ServerNetworkError";
    this.serverUrl = serverUrl;
    this.originalError = originalError;
  }
}

export class ServerApiClient {
  private serverUrl: string;
  private token: string;

  constructor(serverUrl: string, token: string) {
    this.serverUrl = serverUrl.replace(/\/+$/, "");
    this.token = token;
  }

  getServerUrl(): string {
    return this.serverUrl;
  }

  getToken(): string {
    return this.token;
  }

  resolveUrl(path: string): string {
    if (path.startsWith("/")) return this.serverUrl + path;
    return path;
  }

  async request<T>(path: string, options?: RequestInit): Promise<T> {
    const method = options?.method ?? "GET";
    const requestUrl = `${this.serverUrl}/api${path}`;

    return startSentrySpan(
      {
        name: `${method} ${path}`,
        op: "http.client",
        attributes: {
          "http.request.method": method,
          "server.address": this.serverUrl,
          "url.path": path,
        },
      },
      async (span) => {
        const headers: Record<string, string> = {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.token}`,
        };
        if (options?.body instanceof FormData) {
          delete headers["Content-Type"];
        }

        let res: Response;
        try {
          res = await fetch(requestUrl, {
            ...options,
            headers: {
              ...headers,
              ...(options?.headers as Record<string, string>),
            },
          });
        } catch (err) {
          addSentryBreadcrumb({
            category: "api",
            level: "error",
            message: "Network request failed",
            data: { method, url: requestUrl },
          });
          throw new ServerNetworkError(this.serverUrl, err);
        }

        span.setAttribute("http.response.status_code", res.status);
        addSentryBreadcrumb({
          category: "api",
          level: res.ok ? "info" : "error",
          message: `${method} ${path}`,
          data: { method, status: res.status, url: requestUrl },
        });

        if (!res.ok) {
          const body = await res.text();
          throw new Error(`API error ${res.status}: ${body}`);
        }
        if (res.status === 204) return undefined as T;
        return res.json();
      },
    );
  }

  connectEventsWS(): WebSocket {
    const url = new URL(this.serverUrl);
    const proto = url.protocol === "https:" ? "wss:" : "ws:";
    return new WebSocket(`${proto}//${url.host}/api/events?token=${encodeURIComponent(this.token)}`);
  }

  connectRoomWS(roomId: string): WebSocket {
    const url = new URL(this.serverUrl);
    const proto = url.protocol === "https:" ? "wss:" : "ws:";
    return new WebSocket(`${proto}//${url.host}/api/rooms/${roomId}/ws?token=${encodeURIComponent(this.token)}`);
  }

  async uploadAvatar(file: File): Promise<User> {
    const form = new FormData();
    form.append("avatar", file);
    const res = await fetch(`${this.serverUrl}/api/avatar`, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.token}` },
      body: form,
    });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`API error ${res.status}: ${body}`);
    }
    return res.json();
  }

  async uploadEmoji(name: string, file: File): Promise<Emoji> {
    const form = new FormData();
    form.append("name", name);
    form.append("emoji", file);
    const res = await fetch(`${this.serverUrl}/api/emojis`, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.token}` },
      body: form,
    });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`API error ${res.status}: ${body}`);
    }
    return res.json();
  }

  async uploadServerBanner(file: File): Promise<ServerSettings> {
    const form = new FormData();
    form.append("banner", file);
    const res = await fetch(`${this.serverUrl}/api/server-settings/banner`, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.token}` },
      body: form,
    });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`API error ${res.status}: ${body}`);
    }
    return res.json();
  }

  async uploadServerIcon(file: File): Promise<ServerSettings> {
    const form = new FormData();
    form.append("icon", file);
    const res = await fetch(`${this.serverUrl}/api/server-settings/icon`, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.token}` },
      body: form,
    });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`API error ${res.status}: ${body}`);
    }
    return res.json();
  }

  static async probeServer(url: string): Promise<{ name: string; serverIconUrl?: string }> {
    const base = url.replace(/\/+$/, "");
    const res = await fetch(`${base}/api/server-info`);
    if (!res.ok) throw new Error(`Server unreachable (${res.status})`);
    return res.json();
  }

  static async loginToServer(
    url: string, username: string, password: string, rememberMe: boolean,
  ): Promise<LoginResponse> {
    const base = url.replace(/\/+$/, "");
    const res = await fetch(`${base}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password, rememberMe }),
    });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`API error ${res.status}: ${body}`);
    }
    return res.json();
  }

  static async signupToServer(
    url: string, username: string, password: string, rememberMe: boolean,
  ): Promise<LoginResponse> {
    const base = url.replace(/\/+$/, "");
    const res = await fetch(`${base}/api/auth/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password, rememberMe }),
    });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`API error ${res.status}: ${body}`);
    }
    return res.json();
  }

  static async createHostedServer(
    hostingApiUrl: string,
    input: {
      email: string;
      name: string;
      subdomain: string;
      adminUsername: string;
      adminPassword: string;
      turnstileToken?: string;
    },
  ): Promise<{ url: string; name: string; subdomain: string }> {
    const base = hostingApiUrl.replace(/\/+$/, "");
    const payload: Record<string, string> = {
      email: input.email,
      name: input.name,
      subdomain: input.subdomain,
      adminUsername: input.adminUsername,
      adminPassword: input.adminPassword,
    };
    if (input.turnstileToken) {
      payload.turnstileToken = input.turnstileToken;
    }

    const res = await fetch(`${base}/api/servers`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`API error ${res.status}: ${body}`);
    }
    return res.json();
  }
}

// ─── Scoped API functions ───
// Each function takes a client parameter — the route loader provides it.

export function createScopedApi(client: ServerApiClient) {
  const request = <T>(path: string, options?: RequestInit) =>
    client.request<T>(path, options);

  return {
    resolveUrl: (path: string) => client.resolveUrl(path),

    // Auth
    getMe: () => request<User>("/auth/me"),
    logout: () => request<void>("/auth/logout", { method: "POST" }),
    tokenExchange: () => request<{ token: string }>("/auth/token-exchange", { method: "POST" }),
    updateNameplate: (nameplate: string) => request<User>("/users/me/nameplate", { method: "PUT", body: JSON.stringify({ nameplate }) }),

    // Users
    listUsers: () => request<User[]>("/users"),

    // Rooms
    listRooms: () => request<Room[]>("/rooms"),
    createRoom: (name: string, type: "voice" | "text" = "voice", categoryId?: string) =>
      request<Room>("/rooms", { method: "POST", body: JSON.stringify({ name, type, categoryId }) }),
    getRoom: (roomID: string) => request<Room>(`/rooms/${roomID}`),
    updateRoom: (roomID: string, data: { name: string; audioQuality?: string; categoryId?: string }) =>
      request<Room>(`/rooms/${roomID}`, { method: "PATCH", body: JSON.stringify(data) }),
    deleteRoom: (roomID: string) => request<void>(`/rooms/${roomID}`, { method: "DELETE" }),
    reorderRooms: (roomIDs: string[]) =>
      request<void>("/rooms/order", { method: "PUT", body: JSON.stringify({ roomIDs }) }),

    // Messages
    listMessages: (roomID: string, before?: string, opts?: { signal?: AbortSignal }) => {
      const params = before ? `?before=${before}` : "";
      return request<Message[]>(`/rooms/${roomID}/messages${params}`, opts);
    },
    sendMessage: (roomID: string, content: string, attachments: File[] = []) => {
      if (attachments.length === 0) {
        return request<Message>(`/rooms/${roomID}/messages`, { method: "POST", body: JSON.stringify({ content }) });
      }
      const form = new FormData();
      form.append("content", content);
      attachments.forEach((file) => form.append("attachments", file));
      return request<Message>(`/rooms/${roomID}/messages`, { method: "POST", body: form });
    },
    deleteMessage: (roomID: string, messageID: string) =>
      request<void>(`/rooms/${roomID}/messages/${messageID}`, { method: "DELETE" }),
    toggleReaction: (roomID: string, messageID: string, emoji: string) =>
      request<{ added: boolean; reactions: Reaction[] }>(`/rooms/${roomID}/messages/${messageID}/reactions`, {
        method: "PUT", body: JSON.stringify({ emoji }),
      }),

    // Participants
    listParticipants: (roomID: string) => request<Participant[]>(`/rooms/${roomID}/participants`),

    // Voice
    getToken: (roomName: string) =>
      request<TokenResponse>("/token", { method: "POST", body: JSON.stringify({ roomName }) }),
    voiceJoin: (roomID: string) => request<void>(`/rooms/${roomID}/voice-join`, { method: "POST" }),
    voiceLeave: (roomID: string) => request<void>(`/rooms/${roomID}/voice-leave`, { method: "POST" }),
    reportTrackStatus: (roomID: string, data: { identity: string; isMuted: boolean; isCameraOn: boolean; isScreenSharing: boolean; isDeafened: boolean }) =>
      request<void>(`/rooms/${roomID}/voice-track-status`, { method: "POST", body: JSON.stringify(data) }),

    // Avatar
    uploadAvatar: (file: File) => client.uploadAvatar(file),
    deleteAvatar: () => request<User>("/avatar", { method: "DELETE" }),

    // Emojis
    listEmojis: () => request<Emoji[]>("/emojis"),
    uploadEmoji: (name: string, file: File) => client.uploadEmoji(name, file),
    deleteEmoji: (emojiId: string) => request<void>(`/emojis/${emojiId}`, { method: "DELETE" }),

    // Volume prefs
    listVolumePrefs: (opts?: { signal?: AbortSignal }) => request<{ targetUsername: string; volume: number }[]>("/volume-prefs", opts),
    setVolumePref: (targetUsername: string, volume: number) =>
      request<void>("/volume-prefs", { method: "PUT", body: JSON.stringify({ targetUsername, volume }) }),

    // Read positions
    listReadPositions: () => request<RoomUnread[]>("/read-positions"),
    markRoomRead: (roomID: string, lastReadMsgId: string) =>
      request<void>(`/rooms/${roomID}/read-position`, { method: "PUT", body: JSON.stringify({ lastReadMsgId }) }),

    // Mention counts
    listMentionCounts: () => request<Record<string, number>>("/mention-counts"),

    // Link previews
    fetchLinkPreview: (() => {
      const cache = new Map<string, Promise<{ title: string; description: string; image: string }>>();
      return (url: string) => {
        const cached = cache.get(url);
        if (cached) return cached;
        const promise = request<{ title: string; description: string; image: string }>(
          `/link-preview?url=${encodeURIComponent(url)}`
        ).catch((err) => {
          cache.delete(url);
          throw err;
        });
        cache.set(url, promise);
        return promise;
      };
    })(),

    // Conversations
    listConversations: () => request<Conversation[]>("/conversations"),
    findOrCreateConversation: (memberIds: string[]) =>
      request<Conversation & { created: boolean }>("/conversations", {
        method: "POST", body: JSON.stringify({ memberIds }),
      }),
    addConversationMembers: (roomId: string, userIds: string[]) =>
      request<Conversation>(`/conversations/${roomId}/members`, {
        method: "POST", body: JSON.stringify({ userIds }),
      }),

    // Server settings
    getServerSettings: () => request<ServerSettings>("/server-settings"),
    updateServerSettings: (data: ServerSettings) =>
      request<ServerSettings>("/server-settings", { method: "PATCH", body: JSON.stringify(data) }),
    uploadServerBanner: (file: File) => client.uploadServerBanner(file),
    deleteServerBanner: () => request<ServerSettings>("/server-settings/banner", { method: "DELETE" }),
    uploadServerIcon: (file: File) => client.uploadServerIcon(file),
    deleteServerIcon: () => request<ServerSettings>("/server-settings/icon", { method: "DELETE" }),

    // Push notifications
    getVAPIDKey: () => request<{ key: string }>("/push/vapid-key"),
    subscribePush: (subscription: PushSubscriptionJSON) =>
      request<void>("/push/subscribe", { method: "POST", body: JSON.stringify(subscription) }),
    unsubscribePush: (endpoint: string) =>
      request<void>("/push/subscribe", { method: "DELETE", body: JSON.stringify({ endpoint }) }),

    // Roles
    listRoles: () => request<Role[]>("/roles"),
    createRole: (data: {
      name: string; color?: string; icon?: string; position?: number;
      displaySeparately?: boolean; mentionable?: boolean; permissions?: Partial<RolePermissions>;
    }) => request<Role>("/roles", { method: "POST", body: JSON.stringify(data) }),
    getRole: (roleID: string) => request<Role>(`/roles/${roleID}`),
    updateRole: (roleID: string, data: Partial<{
      name: string; color: string; icon: string; position: number;
      displaySeparately: boolean; mentionable: boolean; permissions: RolePermissions;
    }>) => request<Role>(`/roles/${roleID}`, { method: "PATCH", body: JSON.stringify(data) }),
    deleteRole: (roleID: string) => request<void>(`/roles/${roleID}`, { method: "DELETE" }),
    reorderRoles: (roleIds: string[]) =>
      request<void>("/roles/order", { method: "PUT", body: JSON.stringify({ roleIds }) }),
    listRoleMembers: (roleID: string) => request<string[]>(`/roles/${roleID}/members`),
    addRoleMember: (roleID: string, userId: string) =>
      request<void>(`/roles/${roleID}/members`, { method: "POST", body: JSON.stringify({ userId }) }),
    removeRoleMember: (roleID: string, userId: string) =>
      request<void>(`/roles/${roleID}/members/${userId}`, { method: "DELETE" }),

    // Categories
    listCategories: () => request<Category[]>("/categories"),
    createCategory: (name: string) =>
      request<Category>("/categories", { method: "POST", body: JSON.stringify({ name }) }),
    updateCategory: (id: string, data: { name: string }) =>
      request<Category>(`/categories/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    deleteCategory: (id: string) => request<void>(`/categories/${id}`, { method: "DELETE" }),
    reorderCategories: (ids: string[]) =>
      request<void>("/categories/order", { method: "PUT", body: JSON.stringify({ categoryIDs: ids }) }),

    // WebSocket connections
    connectRoomWS: (roomId: string) => client.connectRoomWS(roomId),
    connectEventsWS: () => client.connectEventsWS(),
  };
}

export type ScopedApi = ReturnType<typeof createScopedApi>;
