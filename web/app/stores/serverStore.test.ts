import { useServerStore } from "./serverStore";

function initializeServerStore() {
  useServerStore.getState().initialize({
    serverUrl: "https://chat.blab.test",
    token: "token",
    user: { id: "user_1", username: "dan", createdAt: "" },
    rooms: [],
    roles: [],
    emojis: [],
    categories: [],
    conversations: [],
    users: [],
    serverSettings: { serverName: "Chat", systemChannelId: "" },
    readPositions: [],
    mentionCounts: {},
  });
}

describe("serverStore unread hydration", () => {
  beforeEach(() => {
    useServerStore.getState().teardown();
    initializeServerStore();
  });

  it("does not let a stale bootstrap snapshot roll back a local read", () => {
    useServerStore.getState().setUnread("room_1", "msg_8", ["user_1"]);
    useServerStore.getState().markRead("room_1", "msg_8");

    useServerStore.getState().setUnreadMap([
      { roomId: "room_1", lastReadMsgId: "msg_3", latestMsgId: "msg_8" },
    ]);
    useServerStore.getState().setMentionCounts({ room_1: 2 });

    expect(useServerStore.getState().getLastReadMsgId("room_1")).toBe("msg_8");
    expect(useServerStore.getState().hasUnread("room_1")).toBe(false);
    expect(useServerStore.getState().getMentionCount("room_1")).toBe(0);
  });

  it("keeps mention counts for rooms that are still unread", () => {
    useServerStore.getState().setUnreadMap([
      { roomId: "room_1", lastReadMsgId: "msg_3", latestMsgId: "msg_8" },
    ]);
    useServerStore.getState().setMentionCounts({ room_1: 2 });

    expect(useServerStore.getState().hasUnread("room_1")).toBe(true);
    expect(useServerStore.getState().getMentionCount("room_1")).toBe(2);
  });

  it("keeps deferred permissions distinct from denied permissions", () => {
    useServerStore.getState().initialize({
      serverUrl: "https://chat.blab.test",
      token: "token",
      user: {
        id: "user_1",
        username: "dan",
        createdAt: "",
        roles: [{ id: "role_admin", name: "Admin", color: "#ff00ff", icon: "", position: 1 }],
      },
      rooms: [],
      roles: [],
      emojis: [],
      categories: [],
      conversations: [],
      users: [],
      serverSettings: { serverName: "Chat", systemChannelId: "" },
      readPositions: [],
      mentionCounts: {},
      permissionsHydrated: false,
    });

    expect(useServerStore.getState().permissionsHydrated).toBe(false);
    expect(useServerStore.getState().permissions.manageEmojis).toBe(false);

    useServerStore.getState().setRoles([
      {
        id: "role_admin",
        name: "Admin",
        color: "#ff00ff",
        icon: "",
        position: 1,
        displaySeparately: false,
        mentionable: false,
        isSystem: false,
        isEveryone: false,
        permissions: {
          manageChannels: false,
          manageServerSettings: false,
          manageRoles: false,
          manageMessages: false,
          manageEmojis: true,
        },
        createdAt: "",
      },
    ]);

    expect(useServerStore.getState().permissionsHydrated).toBe(true);
    expect(useServerStore.getState().permissions.manageEmojis).toBe(true);
  });
});
