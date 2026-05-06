import type { ServerEventMap } from "../../types";
import { useMultiServerStore } from "../../stores/multiServerStore";
import { useServerStore } from "../../stores/serverStore";
import { ReconnectingWebSocket } from "./ReconnectingWebSocket";
import type { ServerApiClient } from "../api/client";
import type { ScopedApi } from "../api/client";
import { logError } from "../../utils/logger";

interface EventEnvelope {
  type: string;
  payload: unknown;
}

 
type AnyHandler = (payload: any) => void;

let instance: GlobalEventsService | null = null;

export class GlobalEventsService {
  private rws: ReconnectingWebSocket | null = null;
  private client: ServerApiClient;
  private api: ScopedApi;
  private listeners = new Map<string, Set<AnyHandler>>();
  private isFirstConnect = true;

  constructor(client: ServerApiClient, api: ScopedApi) {
    this.client = client;
    this.api = api;
  }

  connect() {
    this.rws = new ReconnectingWebSocket({
      name: "global-events",
      createSocket: () => this.client.connectEventsWS(),
      onMessage: (e) => {
        try {
          const envelope: EventEnvelope = JSON.parse(e.data);
          this.dispatch(envelope.type, envelope.payload);
        } catch {
          // ignore malformed messages
        }
      },
      onOpen: () => {
        if (this.isFirstConnect) {
          // Skip refetch on initial connect — loader already fetched everything
          this.isFirstConnect = false;
          return;
        }
        // Re-fetch mutable data on reconnect to catch missed events
        this.refetchOnReconnect();
      },
    });

    // Register store-updating handlers
    this.registerStoreHandlers();

    // eslint-disable-next-line @typescript-eslint/no-this-alias
    instance = this;
  }

  private dispatch(type: string, payload: unknown) {
    const handlers = this.listeners.get(type);
    if (handlers) {
      handlers.forEach((h) => h(payload));
    }
  }

  addListener<K extends keyof ServerEventMap>(
    type: K,
    handler: (payload: ServerEventMap[K]) => void,
  ): () => void {
    const key = type as string;
    if (!this.listeners.has(key)) {
      this.listeners.set(key, new Set());
    }
    this.listeners.get(key)!.add(handler as AnyHandler);

    return () => {
      const set = this.listeners.get(key);
      if (set) {
        set.delete(handler as AnyHandler);
        if (set.size === 0) this.listeners.delete(key);
      }
    };
  }

  private registerStoreHandlers() {
    const store = useServerStore.getState;

    // Room events
    this.addListener("room_created", (room) => store().addRoom(room));
    this.addListener("room_updated", (room) => store().updateRoom(room));
    this.addListener("room_deleted", ({ roomId }) => store().removeRoom(roomId));
    this.addListener("rooms_reordered", ({ roomIds }) => store().reorderRooms(roomIds));

    // Role events
    this.addListener("role_created", (role) => store().addRole(role));
    this.addListener("role_updated", (role) => store().updateRole(role));
    this.addListener("role_deleted", ({ roleId }) => store().removeRole(roleId));
    this.addListener("roles_reordered", ({ roleIds }) => store().reorderRoles(roleIds));

    // Category events
    this.addListener("category_created", (category) => store().addCategory(category));
    this.addListener("category_updated", (category) => store().updateCategory(category));
    this.addListener("category_deleted", ({ categoryId }) => store().removeCategory(categoryId));
    this.addListener("categories_reordered", ({ categoryIds }) => store().reorderCategories(categoryIds));

    // Emoji events
    this.addListener("emoji_created", (emoji) => store().addEmoji(emoji));
    this.addListener("emoji_deleted", ({ emojiId }) => store().removeEmoji(emojiId));

    // Voice events
    this.addListener("voice_participant_joined", ({ roomId, identity }) =>
      store().addVoiceParticipant(roomId, identity));
    this.addListener("voice_participant_left", ({ roomId, identity }) =>
      store().removeVoiceParticipant(roomId, identity));
    this.addListener("voice_track_status_changed", ({ roomId, identity, isMuted, isCameraOn, isScreenSharing, isDeafened }) =>
      store().updateVoiceTrackStatus(roomId, identity, { isMuted, isCameraOn, isScreenSharing, isDeafened }));

    // Server settings events
    this.addListener("server_settings_updated", (settings) => {
      store().setServerSettings(settings);
      useMultiServerStore.getState().updateServer(this.client.getServerUrl(), {
        name: settings.serverName,
        serverIconUrl: settings.serverIconUrl,
      });
    });

    // Conversation events
    this.addListener("conversation_created", (data) => {
      const userId = store().user?.id;
      if (!userId) return;
      if (!data.members.some((m) => m.id === userId)) return;
      store().addConversation({ room: data.room, members: data.members });
    });
    this.addListener("conversation_members_added", (data) => {
      const userId = store().user?.id;
      if (!userId) return;
      if (!data.members.some((m) => m.id === userId)) return;
      const existing = store().conversations.find((c) => c.room.id === data.room.id);
      if (existing) {
        store().updateConversation({ room: data.room, members: data.members });
      } else {
        store().addConversation({ room: data.room, members: data.members });
      }
    });

    // Unread tracking
    this.addListener("new_message", (payload) => {
      store().setUnread(payload.roomId, payload.msgId, payload.mentions);
    });

    // Refresh user and users list when roles change
    this.addListener("role_updated", () => { this.refreshUser(); this.refreshUsers(); });
    this.addListener("role_member_added", () => { this.refreshUser(); this.refreshUsers(); });
    this.addListener("role_member_removed", () => { this.refreshUser(); this.refreshUsers(); });

    // User updates
    this.addListener("user_updated", (user) => {
      if (store().user?.id === user.id) {
        store().setUser(user);
      }
      const users = store().users.map(u => u.id === user.id ? user : u);
      store().setUsers(users);
    });
  }

  private async refreshUser() {
    try {
      const user = await this.api.getMe();
      useServerStore.getState().setUser(user);
    } catch (e) {
      logError("GlobalEvents.refreshUser", e);
    }
  }

  private async refreshUsers() {
    try {
      const users = await this.api.listUsers();
      useServerStore.getState().setUsers(users ?? []);
    } catch (e) {
      logError("GlobalEvents.refreshUsers", e);
    }
  }

  private async refetchOnReconnect() {
    const store = useServerStore.getState;
    try {
      const [rooms, roles, emojis, categories, conversations, readPositions, mentionCounts, users, serverSettings] =
        await Promise.all([
          this.api.listRooms(),
          this.api.listRoles(),
          this.api.listEmojis(),
          this.api.listCategories(),
          this.api.listConversations(),
          this.api.listReadPositions(),
          this.api.listMentionCounts(),
          this.api.listUsers(),
          this.api.getServerSettings(),
        ]);
      store().setRooms(rooms ?? []);
      store().setRoles(roles ?? []);
      store().setEmojis(emojis ?? []);
      store().setCategories(categories ?? []);
      store().setConversations(conversations ?? []);
      store().setUnreadMap(readPositions);
      store().setMentionCounts(mentionCounts);
      store().setUsers(users ?? []);
      store().setServerSettings(serverSettings);
      useMultiServerStore.getState().updateServer(this.client.getServerUrl(), {
        name: serverSettings.serverName,
        serverIconUrl: serverSettings.serverIconUrl,
      });
    } catch (e) {
      logError("GlobalEvents.refetch", e);
    }
  }

  destroy() {
    this.rws?.destroy();
    this.listeners.clear();
    if (instance === this) instance = null;
  }

  static getInstance(): GlobalEventsService | null {
    return instance;
  }
}
