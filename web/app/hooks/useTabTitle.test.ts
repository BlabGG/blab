import { renderHook } from "@testing-library/react";
import { useTabTitle } from "./useTabTitle";
import type { Room, Conversation } from "../types";

function makeRoom(overrides: Partial<Room> = {}): Room {
  return {
    id: "room1",
    name: "general",
    type: "text",
    position: 0,
    createdAt: "2024-01-01T00:00:00Z",
    ...overrides,
  };
}

function makeConversation(roomId: string, memberNames: string[]): Conversation {
  return {
    room: makeRoom({ id: roomId, name: `dm-${roomId}`, type: "dm" }),
    members: memberNames.map((name, i) => ({
      id: `u${i}`,
      username: name,
      createdAt: "2024-01-01T00:00:00Z",
    })),
  };
}

describe("useTabTitle", () => {
  afterEach(() => {
    document.title = "";
  });

  it("sets title to channel name with # prefix for text rooms", () => {
    const room = makeRoom({ name: "general" });
    renderHook(() =>
      useTabTitle({ currentRoom: room, conversations: [], userId: "u0" }),
    );
    expect(document.title).toBe("#general - Blab");
  });

  it("sets title to 'Blab' when no room is selected", () => {
    renderHook(() =>
      useTabTitle({ currentRoom: null, conversations: [], userId: "u0" }),
    );
    expect(document.title).toBe("Blab");
  });

  it("sets title to DM recipient username for 1:1 DMs", () => {
    const conv = makeConversation("dm1", ["me", "alice"]);
    renderHook(() =>
      useTabTitle({
        currentRoom: conv.room,
        conversations: [conv],
        userId: "u0", // "me" is u0
      }),
    );
    expect(document.title).toBe("alice - Blab");
  });

  it("sets title to comma-separated names for group DMs", () => {
    const conv = makeConversation("dm1", ["me", "alice", "bob"]);
    renderHook(() =>
      useTabTitle({
        currentRoom: conv.room,
        conversations: [conv],
        userId: "u0", // "me" is u0
      }),
    );
    expect(document.title).toBe("alice, bob - Blab");
  });

  it("shows 'DM - Blab' when DM conversation not found", () => {
    const room = makeRoom({ id: "missing", type: "dm" });
    renderHook(() =>
      useTabTitle({ currentRoom: room, conversations: [], userId: "u0" }),
    );
    expect(document.title).toBe("DM - Blab");
  });

  it("returns getDMRecipient function", () => {
    const conv = makeConversation("dm1", ["me", "alice"]);
    const { result } = renderHook(() =>
      useTabTitle({
        currentRoom: conv.room,
        conversations: [conv],
        userId: "u0",
      }),
    );
    const recipient = result.current(conv.room);
    expect(recipient?.username).toBe("alice");
  });
});
