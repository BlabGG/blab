import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDesktopNotifications } from "./useDesktopNotifications";
import type { ScopedApi } from "../services/api/client";
import type { GlobalEventsService } from "../services/websocket/GlobalEventsService";
import type { Conversation, NewMessageEvent, Room } from "../types";

vi.mock("./usePushNotifications", () => ({
  default: vi.fn(),
}));

function makeRoom(overrides: Partial<Room> = {}): Room {
  return {
    id: "room_1",
    name: "general",
    type: "text",
    position: 0,
    createdAt: "2024-01-01T00:00:00Z",
    ...overrides,
  };
}

function makeApi(rooms: Room[]) {
  return {
    listRooms: vi.fn().mockResolvedValue(rooms),
  } as unknown as ScopedApi;
}

function makeEventsService() {
  let newMessageHandler: ((payload: NewMessageEvent) => void) | null = null;

  return {
    service: {
      addListener: vi.fn((type: string, handler: (payload: NewMessageEvent) => void) => {
        if (type === "new_message") newMessageHandler = handler;
        return vi.fn();
      }),
    },
    emitNewMessage(payload: NewMessageEvent) {
      newMessageHandler?.(payload);
    },
  };
}

describe("useDesktopNotifications", () => {
  const notificationSpy = vi.fn();
  const showNotification = vi.fn();

  beforeEach(() => {
    notificationSpy.mockClear();
    showNotification.mockClear();

    Object.defineProperty(window, "Notification", {
      configurable: true,
      value: class {
        static permission = "granted";

        constructor(title: string, options?: NotificationOptions) {
          notificationSpy(title, options);
        }
      },
    });

    Object.defineProperty(globalThis, "Notification", {
      configurable: true,
      value: window.Notification,
    });

    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: {
        ready: Promise.resolve({ showNotification }),
      },
    });

    Object.defineProperty(window, "electronAPI", {
      configurable: true,
      value: undefined,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("shows a service-worker notification when the current user is mentioned in the open channel", async () => {
    const room = makeRoom();
    const api = makeApi([room]);
    const events = makeEventsService();
    const currentRoomRef = { current: room };

    renderHook(() =>
      useDesktopNotifications({
        userId: "user_web",
        currentRoomRef,
        rooms: [room],
        conversations: [],
        api,
        eventsService: events.service as unknown as GlobalEventsService,
      }),
    );

    events.emitNewMessage({
      roomId: room.id,
      msgId: "msg_1",
      userId: "user_ios",
      preview: "@web hello",
      mentions: ["user_web"],
    });

    await waitFor(() =>
      expect(showNotification).toHaveBeenCalledWith(
        "Mentioned in #general",
        expect.objectContaining({
          body: "@web hello",
          tag: expect.stringMatching(/^mention-room_1-\d+$/),
          data: { url: "/channels/general" },
          renotify: true,
          silent: false,
        }),
      ),
    );
    expect(notificationSpy).not.toHaveBeenCalled();
    expect(api.listRooms).not.toHaveBeenCalled();
  });

  it("uses the channel name for mentions from another room", async () => {
    const currentRoom = makeRoom({ id: "room_7", name: "announcements" });
    const mentionedRoom = makeRoom({ id: "room_1", name: "general" });
    const events = makeEventsService();
    const showElectronNotification = vi.fn().mockResolvedValue({ ok: true });

    Object.defineProperty(window, "electronAPI", {
      configurable: true,
      value: {
        showNotification: showElectronNotification,
      } as unknown as Window["electronAPI"],
    });

    renderHook(() =>
      useDesktopNotifications({
        userId: "user_web",
        currentRoomRef: { current: currentRoom },
        rooms: [currentRoom, mentionedRoom],
        conversations: [],
        api: makeApi([currentRoom, mentionedRoom]),
        eventsService: events.service as unknown as GlobalEventsService,
      }),
    );

    events.emitNewMessage({
      roomId: mentionedRoom.id,
      msgId: "msg_1",
      userId: "user_ios",
      preview: "@web hello",
      mentions: ["user_web"],
    });

    await waitFor(() =>
      expect(showElectronNotification).toHaveBeenCalledWith(
        "Mentioned in #general",
        "@web hello",
        expect.objectContaining({
          tag: expect.stringMatching(/^mention-room_1-\d+$/),
          url: "/channels/general",
        }),
      ),
    );
  });

  it("still suppresses direct-message notifications for the open conversation", () => {
    const room = makeRoom({ id: "dm_1", name: "dm_1", type: "dm" });
    const conversations: Conversation[] = [{
      room,
      members: [
        { id: "user_web", username: "web", createdAt: "2024-01-01T00:00:00Z" },
        { id: "user_ios", username: "ios", createdAt: "2024-01-01T00:00:00Z" },
      ],
    }];
    const events = makeEventsService();

    renderHook(() =>
      useDesktopNotifications({
        userId: "user_web",
        currentRoomRef: { current: room },
        rooms: [],
        conversations,
        api: makeApi([]),
        eventsService: events.service as unknown as GlobalEventsService,
      }),
    );

    events.emitNewMessage({
      roomId: room.id,
      msgId: "msg_1",
      userId: "user_ios",
      preview: "hello",
    });

    expect(notificationSpy).not.toHaveBeenCalled();
    expect(showNotification).not.toHaveBeenCalled();
  });

  it("uses the native Electron notification bridge when available", async () => {
    const room = makeRoom();
    const events = makeEventsService();
    const showElectronNotification = vi.fn().mockResolvedValue({ ok: true });

    Object.defineProperty(window, "electronAPI", {
      configurable: true,
      value: {
        showNotification: showElectronNotification,
      } as unknown as Window["electronAPI"],
    });

    renderHook(() =>
      useDesktopNotifications({
        userId: "user_web",
        currentRoomRef: { current: room },
        rooms: [room],
        conversations: [],
        api: makeApi([room]),
        eventsService: events.service as unknown as GlobalEventsService,
      }),
    );

    events.emitNewMessage({
      roomId: room.id,
      msgId: "msg_1",
      userId: "user_ios",
      preview: "@web hello",
      mentions: ["user_web"],
    });

    await waitFor(() =>
      expect(showElectronNotification).toHaveBeenCalledWith(
        "Mentioned in #general",
        "@web hello",
        expect.objectContaining({
          tag: expect.stringMatching(/^mention-room_1-\d+$/),
          url: "/channels/general",
        }),
      ),
    );
    expect(notificationSpy).not.toHaveBeenCalled();
    expect(showNotification).not.toHaveBeenCalled();
  });

  it("falls back to a page notification when the Electron bridge reports failure", async () => {
    const room = makeRoom();
    const events = makeEventsService();
    const showElectronNotification = vi.fn().mockResolvedValue({ ok: false, reason: "show-timeout" });

    Object.defineProperty(window, "electronAPI", {
      configurable: true,
      value: {
        showNotification: showElectronNotification,
      } as unknown as Window["electronAPI"],
    });

    renderHook(() =>
      useDesktopNotifications({
        userId: "user_web",
        currentRoomRef: { current: room },
        rooms: [room],
        conversations: [],
        api: makeApi([room]),
        eventsService: events.service as unknown as GlobalEventsService,
      }),
    );

    events.emitNewMessage({
      roomId: room.id,
      msgId: "msg_1",
      userId: "user_ios",
      preview: "@web hello",
      mentions: ["user_web"],
    });

    await waitFor(() =>
      expect(notificationSpy).toHaveBeenCalledWith(
        "Mentioned in #general",
        expect.objectContaining({
          body: "@web hello",
          tag: expect.stringMatching(/^mention-room_1-\d+$/),
          data: { url: "/channels/general" },
        }),
      ),
    );
  });

  it("falls back to a page notification if the service worker is not ready", async () => {
    vi.useFakeTimers();
    const room = makeRoom();
    const events = makeEventsService();

    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: {
        ready: new Promise(() => {}),
      },
    });

    renderHook(() =>
      useDesktopNotifications({
        userId: "user_web",
        currentRoomRef: { current: room },
        rooms: [room],
        conversations: [],
        api: makeApi([room]),
        eventsService: events.service as unknown as GlobalEventsService,
      }),
    );

    events.emitNewMessage({
      roomId: room.id,
      msgId: "msg_1",
      userId: "user_ios",
      preview: "@web hello",
      mentions: ["user_web"],
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(750);
    });

    expect(notificationSpy).toHaveBeenCalledWith(
      "Mentioned in #general",
      expect.objectContaining({
        body: "@web hello",
        tag: expect.stringMatching(/^mention-room_1-\d+$/),
        data: { url: "/channels/general" },
        renotify: true,
        silent: false,
      }),
    );
  });
});
