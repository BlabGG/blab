import { renderHook } from "@testing-library/react";
import { useAppBadge } from "./useAppBadge";
import type { Conversation } from "../types";

function makeConversation(roomId: string): Conversation {
  return {
    room: {
      id: roomId,
      name: `room-${roomId}`,
      type: "text",
      position: 0,
      createdAt: "2024-01-01T00:00:00Z",
    },
    members: [],
  };
}

describe("useAppBadge", () => {
  let setAppBadgeSpy: ReturnType<typeof vi.fn>;
  let clearAppBadgeSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    setAppBadgeSpy = vi.fn();
    clearAppBadgeSpy = vi.fn();
    Object.defineProperty(navigator, "setAppBadge", {
      value: setAppBadgeSpy,
      writable: true,
      configurable: true,
    });
    Object.defineProperty(navigator, "clearAppBadge", {
      value: clearAppBadgeSpy,
      writable: true,
      configurable: true,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("sets badge count to the number of unread conversations", () => {
    const conversations = [makeConversation("r1"), makeConversation("r2"), makeConversation("r3")];
    const hasUnread = (id: string) => id === "r1" || id === "r3";

    renderHook(() => useAppBadge(conversations, hasUnread));

    expect(setAppBadgeSpy).toHaveBeenCalledWith(2);
  });

  it("clears badge when no conversations have unread messages", () => {
    const conversations = [makeConversation("r1")];
    const hasUnread = () => false;

    renderHook(() => useAppBadge(conversations, hasUnread));

    expect(clearAppBadgeSpy).toHaveBeenCalled();
  });

  it("clears badge when conversations list is empty", () => {
    renderHook(() => useAppBadge([], () => false));

    expect(clearAppBadgeSpy).toHaveBeenCalled();
  });
});
