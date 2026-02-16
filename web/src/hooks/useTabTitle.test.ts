import { renderHook } from "@testing-library/react";
import { useTabTitle } from "./useTabTitle";
import type { Room, Conversation } from "../types";

function makeRoom(overrides: Partial<Room> = {}): Room {
  return { id: "r1", name: "general", type: "text", position: 0, createdAt: "" , ...overrides };
}

describe("useTabTitle", () => {
  afterEach(() => {
    document.title = "";
  });

  it("sets title for text rooms", () => {
    renderHook(() =>
      useTabTitle({
        currentRoom: makeRoom({ name: "general" }),
        conversations: [],
        userId: "u1",
      }),
    );
    expect(document.title).toBe("#general - Banter");
  });

  it("sets title for DM rooms", () => {
    const room = makeRoom({ id: "dm1", type: "dm", name: "dm-room" });
    const conversations: Conversation[] = [
      {
        room,
        members: [
          { id: "u1", username: "me", createdAt: "" },
          { id: "u2", username: "friend", createdAt: "" },
        ],
      },
    ];
    renderHook(() =>
      useTabTitle({ currentRoom: room, conversations, userId: "u1" }),
    );
    expect(document.title).toBe("friend - Banter");
  });

  it("sets title to Banter when no room", () => {
    renderHook(() =>
      useTabTitle({ currentRoom: null, conversations: [], userId: "u1" }),
    );
    expect(document.title).toBe("Banter");
  });

  it("sets title for group DM", () => {
    const room = makeRoom({ id: "dm1", type: "dm", name: "dm-room" });
    const conversations: Conversation[] = [
      {
        room,
        members: [
          { id: "u1", username: "me", createdAt: "" },
          { id: "u2", username: "alice", createdAt: "" },
          { id: "u3", username: "bob", createdAt: "" },
        ],
      },
    ];
    renderHook(() =>
      useTabTitle({ currentRoom: room, conversations, userId: "u1" }),
    );
    expect(document.title).toBe("alice, bob - Banter");
  });
});
