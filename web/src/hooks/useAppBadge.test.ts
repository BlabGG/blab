import { renderHook } from "@testing-library/react";
import { useAppBadge } from "./useAppBadge";
import type { Conversation } from "../types";

function makeConv(roomId: string): Conversation {
  return {
    room: { id: roomId, name: "test", type: "dm", position: 0, createdAt: "" },
    members: [],
  };
}

describe("useAppBadge", () => {
  let setAppBadge: ReturnType<typeof vi.fn>;
  let clearAppBadge: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    setAppBadge = vi.fn();
    clearAppBadge = vi.fn();
    Object.defineProperty(navigator, "setAppBadge", {
      value: setAppBadge,
      writable: true,
      configurable: true,
    });
    Object.defineProperty(navigator, "clearAppBadge", {
      value: clearAppBadge,
      writable: true,
      configurable: true,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("sets badge count matching unread conversations", () => {
    const conversations = [makeConv("r1"), makeConv("r2"), makeConv("r3")];
    const hasUnread = (id: string) => id === "r1" || id === "r3";

    renderHook(() => useAppBadge(conversations, hasUnread));
    expect(setAppBadge).toHaveBeenCalledWith(2);
  });

  it("clears badge when no unread", () => {
    const conversations = [makeConv("r1")];
    const hasUnread = () => false;

    renderHook(() => useAppBadge(conversations, hasUnread));
    expect(clearAppBadge).toHaveBeenCalled();
  });
});
