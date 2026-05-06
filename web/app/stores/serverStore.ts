import { create } from "zustand";
import type {
  Room, User, Role, Category, Conversation, Participant,
  RoomUnread, ServerSettings, Emoji,
} from "../types";
import { setActiveServerContext, setSentryUser } from "../observability/sentry";

function msgNum(id: string): number {
  const n = parseInt(id.replace("msg_", ""), 10);
  return isNaN(n) ? 0 : n;
}

export interface Permissions {
  manageChannels: boolean;
  manageServerSettings: boolean;
  manageRoles: boolean;
  manageMessages: boolean;
  manageEmojis: boolean;
  isSuperAdmin: boolean;
}

function computePermissions(user: User | null, roles: Role[]): Permissions {
  if (!user) {
    return {
      manageChannels: false,
      manageServerSettings: false,
      manageRoles: false,
      manageMessages: false,
      manageEmojis: false,
      isSuperAdmin: false,
    };
  }
  const userRoleIds = new Set((user.roles ?? []).map((r) => r.id));
  const userRoles = roles.filter((r) => userRoleIds.has(r.id));
  return {
    manageChannels: userRoles.some((r) => r.permissions.manageChannels),
    manageServerSettings: userRoles.some((r) => r.permissions.manageServerSettings),
    manageRoles: userRoles.some((r) => r.permissions.manageRoles),
    manageMessages: userRoles.some((r) => r.permissions.manageMessages),
    manageEmojis: userRoles.some((r) => r.permissions.manageEmojis),
    isSuperAdmin: userRoles.some((r) => r.isSystem && !r.isEveryone),
  };
}

interface ServerState {
  serverUrl: string | null;
  token: string | null;
  user: User | null;
  rooms: Room[];
  roles: Role[];
  emojis: Emoji[];
  categories: Category[];
  conversations: Conversation[];
  users: User[];
  serverSettings: ServerSettings;
  voiceParticipants: Map<string, Participant[]>;
  unreadMap: Map<string, RoomUnread>;
  mentionCounts: Map<string, number>;
  permissions: Permissions;
  permissionsHydrated: boolean;
}

interface ServerActions {
  initialize: (data: {
    serverUrl: string;
    token: string;
    user: User;
    rooms: Room[];
    roles: Role[];
    emojis: Emoji[];
    categories: Category[];
    conversations: Conversation[];
    users: User[];
    serverSettings: ServerSettings;
    readPositions: RoomUnread[];
    mentionCounts: Record<string, number>;
    permissionsHydrated?: boolean;
  }) => void;
  teardown: () => void;

  // User
  setUser: (user: User) => void;

  // Rooms
  addRoom: (room: Room) => void;
  updateRoom: (room: Room) => void;
  removeRoom: (roomId: string) => void;
  reorderRooms: (roomIds: string[]) => void;
  setRooms: (rooms: Room[]) => void;

  // Roles
  addRole: (role: Role) => void;
  updateRole: (role: Role) => void;
  removeRole: (roleId: string) => void;
  reorderRoles: (roleIds: string[]) => void;
  setRoles: (roles: Role[]) => void;

  // Emojis
  addEmoji: (emoji: Emoji) => void;
  removeEmoji: (emojiId: string) => void;
  setEmojis: (emojis: Emoji[]) => void;

  // Categories
  addCategory: (category: Category) => void;
  updateCategory: (category: Category) => void;
  removeCategory: (categoryId: string) => void;
  reorderCategories: (categoryIds: string[]) => void;
  setCategories: (categories: Category[]) => void;

  // Conversations
  addConversation: (conv: Conversation) => void;
  updateConversation: (conv: Conversation) => void;
  setConversations: (conversations: Conversation[]) => void;

  // Users
  setUsers: (users: User[]) => void;

  // Voice
  setVoiceParticipants: (roomId: string, participants: Participant[]) => void;
  addVoiceParticipant: (roomId: string, identity: string) => void;
  removeVoiceParticipant: (roomId: string, identity: string) => void;
  updateVoiceTrackStatus: (roomId: string, identity: string, status: { isMuted: boolean; isCameraOn: boolean; isScreenSharing: boolean; isDeafened: boolean }) => void;

  // Server settings
  setServerSettings: (settings: ServerSettings) => void;

  // Unread tracking
  markRead: (roomId: string, msgId: string) => void;
  setUnread: (roomId: string, msgId: string, mentions?: string[]) => void;
  hasUnread: (roomId: string) => boolean;
  getLastReadMsgId: (roomId: string) => string | null;
  getMentionCount: (roomId: string) => number;
  setUnreadMap: (positions: RoomUnread[]) => void;
  setMentionCounts: (counts: Record<string, number>) => void;
}

export type ServerStore = ServerState & ServerActions;

const initialState: ServerState = {
  serverUrl: null,
  token: null,
  user: null,
  rooms: [],
  roles: [],
  emojis: [],
  categories: [],
  conversations: [],
  users: [],
  serverSettings: { serverName: "Blab", systemChannelId: "", serverBannerUrl: "", serverIconUrl: "" },
  voiceParticipants: new Map(),
  unreadMap: new Map(),
  mentionCounts: new Map(),
  permissions: {
    manageChannels: false,
    manageServerSettings: false,
    manageRoles: false,
    manageMessages: false,
    manageEmojis: false,
    isSuperAdmin: false,
  },
  permissionsHydrated: false,
};

export const useServerStore = create<ServerStore>()((set, get) => ({
  ...initialState,

  initialize: (data) => {
    const unreadMap = new Map<string, RoomUnread>();
    for (const item of data.readPositions) {
      unreadMap.set(item.roomId, item);
    }
    const permissions = computePermissions(data.user, data.roles);
    set({
      serverUrl: data.serverUrl,
      token: data.token,
      user: data.user,
      rooms: data.rooms ?? [],
      roles: data.roles ?? [],
      emojis: data.emojis ?? [],
      categories: data.categories ?? [],
      conversations: data.conversations ?? [],
      users: data.users ?? [],
      serverSettings: data.serverSettings,
      voiceParticipants: new Map(),
      unreadMap,
      mentionCounts: new Map(Object.entries(data.mentionCounts)),
      permissions,
      permissionsHydrated: data.permissionsHydrated ?? true,
    });
    setSentryUser(data.user);
    setActiveServerContext(data.serverUrl, data.serverSettings.serverName);
  },

  teardown: () => {
    set(initialState);
    setSentryUser(null);
    setActiveServerContext(null);
  },

  // User
  setUser: (user) => {
    set((state) => ({
      user,
      permissions: computePermissions(user, state.roles),
    }));
    setSentryUser(user);
  },

  // Rooms
  addRoom: (room) =>
    set((state) => {
      if (state.rooms.some((r) => r.id === room.id)) return state;
      return { rooms: [...state.rooms, room] };
    }),
  updateRoom: (room) =>
    set((state) => ({ rooms: state.rooms.map((r) => (r.id === room.id ? room : r)) })),
  removeRoom: (roomId) =>
    set((state) => ({ rooms: state.rooms.filter((r) => r.id !== roomId) })),
  reorderRooms: (roomIds) =>
    set((state) => {
      const byId = new Map(state.rooms.map((r) => [r.id, r]));
      const reordered = roomIds
        .map((id, i) => {
          const room = byId.get(id);
          return room ? { ...room, position: i } : null;
        })
        .filter((r): r is Room => r !== null);
      const reorderedIds = new Set(roomIds);
      const rest = state.rooms.filter((r) => !reorderedIds.has(r.id));
      return { rooms: [...reordered, ...rest] };
    }),
  setRooms: (rooms) => set({ rooms }),

  // Roles
  addRole: (role) =>
    set((state) => {
      if (state.roles.some((r) => r.id === role.id)) return state;
      return { roles: [...state.roles, role] };
    }),
  updateRole: (role) =>
    set((state) => {
      const roles = state.roles.map((r) => (r.id === role.id ? role : r));
      return { roles, permissions: computePermissions(state.user, roles) };
    }),
  removeRole: (roleId) =>
    set((state) => {
      const roles = state.roles.filter((r) => r.id !== roleId);
      return { roles, permissions: computePermissions(state.user, roles) };
    }),
  reorderRoles: (roleIds) =>
    set((state) => {
      const byId = new Map(state.roles.map((r) => [r.id, r]));
      return {
        roles: roleIds
          .map((id, i) => {
            const role = byId.get(id);
            return role ? { ...role, position: i } : null;
          })
          .filter((r): r is Role => r !== null),
      };
    }),
  setRoles: (roles) =>
    set((state) => ({ roles, permissions: computePermissions(state.user, roles), permissionsHydrated: true })),

  // Emojis
  addEmoji: (emoji) =>
    set((state) => {
      if (state.emojis.some((e) => e.id === emoji.id)) return state;
      return { emojis: [...state.emojis, emoji].sort((a, b) => a.name.localeCompare(b.name)) };
    }),
  removeEmoji: (emojiId) =>
    set((state) => ({ emojis: state.emojis.filter((e) => e.id !== emojiId) })),
  setEmojis: (emojis) =>
    set({ emojis: [...emojis].sort((a, b) => a.name.localeCompare(b.name)) }),

  // Categories
  addCategory: (category) =>
    set((state) => {
      if (state.categories.some((c) => c.id === category.id)) return state;
      return { categories: [...state.categories, category] };
    }),
  updateCategory: (category) =>
    set((state) => ({ categories: state.categories.map((c) => (c.id === category.id ? category : c)) })),
  removeCategory: (categoryId) =>
    set((state) => ({ categories: state.categories.filter((c) => c.id !== categoryId) })),
  reorderCategories: (categoryIds) =>
    set((state) => {
      const byId = new Map(state.categories.map((c) => [c.id, c]));
      return {
        categories: categoryIds
          .map((id, i) => {
            const cat = byId.get(id);
            return cat ? { ...cat, position: i } : null;
          })
          .filter((c): c is Category => c !== null),
      };
    }),
  setCategories: (categories) => set({ categories }),

  // Conversations
  addConversation: (conv) =>
    set((state) => {
      if (state.conversations.some((c) => c.room.id === conv.room.id)) return state;
      return { conversations: [conv, ...state.conversations] };
    }),
  updateConversation: (conv) =>
    set((state) => ({
      conversations: state.conversations.map((c) =>
        c.room.id === conv.room.id ? conv : c
      ),
    })),
  setConversations: (conversations) => set({ conversations }),

  // Users
  setUsers: (users) => set({ users }),

  // Voice participants
  setVoiceParticipants: (roomId, participants) =>
    set((state) => {
      const next = new Map(state.voiceParticipants);
      next.set(roomId, participants.filter((p) => p.identity.trim() !== ""));
      return { voiceParticipants: next };
    }),
  addVoiceParticipant: (roomId, identity) =>
    set((state) => {
      const normalizedIdentity = identity.trim();
      if (!normalizedIdentity) return state;
      const next = new Map(state.voiceParticipants);
      const current = next.get(roomId) ?? [];
      if (current.some((p) => p.identity === normalizedIdentity)) return state;
      next.set(roomId, [...current, { identity: normalizedIdentity, sid: normalizedIdentity, isMuted: true, isCameraOn: false, isScreenSharing: false }]);
      return { voiceParticipants: next };
    }),
  removeVoiceParticipant: (roomId, identity) =>
    set((state) => {
      const normalizedIdentity = identity.trim();
      if (!normalizedIdentity) return state;
      const next = new Map(state.voiceParticipants);
      const current = next.get(roomId);
      if (!current) return state;
      next.set(roomId, current.filter((p) => p.identity !== normalizedIdentity));
      return { voiceParticipants: next };
    }),
  updateVoiceTrackStatus: (roomId, identity, status) =>
    set((state) => {
      const normalizedIdentity = identity.trim();
      if (!normalizedIdentity) return state;
      const current = state.voiceParticipants.get(roomId);
      if (!current) return state;
      const idx = current.findIndex((p) => p.identity === normalizedIdentity);
      if (idx === -1) return state;
      const updated = [...current];
      updated[idx] = { ...updated[idx], ...status };
      const next = new Map(state.voiceParticipants);
      next.set(roomId, updated);
      return { voiceParticipants: next };
    }),

  // Server settings
  setServerSettings: (settings) => {
    set({ serverSettings: settings });
    setActiveServerContext(get().serverUrl, settings.serverName);
  },

  // Unread tracking
  markRead: (roomId, msgId) => {
    set((state) => {
      const existing = state.unreadMap.get(roomId);
      if (existing && msgNum(existing.lastReadMsgId) >= msgNum(msgId)) {
        return state;
      }
      const next = new Map(state.unreadMap);
      next.set(roomId, {
        roomId,
        lastReadMsgId: msgId,
        latestMsgId: existing?.latestMsgId ?? msgId,
      });
      const mentionCounts = new Map(state.mentionCounts);
      mentionCounts.delete(roomId);
      return { unreadMap: next, mentionCounts };
    });
  },

  setUnread: (roomId, msgId, mentions) => {
    set((state) => {
      const next = new Map(state.unreadMap);
      const existing = next.get(roomId);
      next.set(roomId, {
        roomId,
        lastReadMsgId: existing?.lastReadMsgId ?? "",
        latestMsgId: msgId,
      });
      let mentionCounts = state.mentionCounts;
      if (state.user && mentions?.includes(state.user.id)) {
        mentionCounts = new Map(state.mentionCounts);
        mentionCounts.set(roomId, (mentionCounts.get(roomId) ?? 0) + 1);
      }
      return { unreadMap: next, mentionCounts };
    });
  },

  hasUnread: (roomId) => {
    const entry = get().unreadMap.get(roomId);
    if (!entry || !entry.latestMsgId) return false;
    if (!entry.lastReadMsgId) return true;
    return msgNum(entry.latestMsgId) > msgNum(entry.lastReadMsgId);
  },

  getLastReadMsgId: (roomId) => {
    const entry = get().unreadMap.get(roomId);
    return entry?.lastReadMsgId || null;
  },

  getMentionCount: (roomId) => {
    return get().mentionCounts.get(roomId) ?? 0;
  },

  setUnreadMap: (positions) => {
    set((state) => {
      const map = new Map<string, RoomUnread>();
      for (const item of positions) {
        const existing = state.unreadMap.get(item.roomId);
        if (existing && msgNum(existing.lastReadMsgId) > msgNum(item.lastReadMsgId)) {
          map.set(item.roomId, { ...item, lastReadMsgId: existing.lastReadMsgId });
        } else {
          map.set(item.roomId, item);
        }
      }

      for (const [roomId, existing] of state.unreadMap) {
        if (!map.has(roomId) && existing.latestMsgId) {
          map.set(roomId, existing);
        }
      }

      return { unreadMap: map };
    });
  },

  setMentionCounts: (counts) => {
    set((state) => {
      const mentionCounts = new Map<string, number>();
      for (const [roomId, count] of Object.entries(counts)) {
        if (count <= 0) continue;
        const unread = state.unreadMap.get(roomId);
        if (!unread) continue;
        if (!unread.lastReadMsgId || msgNum(unread.latestMsgId) > msgNum(unread.lastReadMsgId)) {
          mentionCounts.set(roomId, count);
        }
      }
      return { mentionCounts };
    });
  },
}));
