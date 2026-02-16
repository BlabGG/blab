import { renderHook, act } from "@testing-library/react";
import { useMessages } from "./useMessages";

vi.mock("../api/client", () => ({
  listMessages: vi.fn(),
  sendMessage: vi.fn(),
  connectRoomWS: vi.fn(),
  toggleReaction: vi.fn(),
}));

vi.mock("./useReconnectingWebSocket", () => ({
  useReconnectingWebSocket: vi.fn(),
}));

vi.mock("../utils/haptic", () => ({
  haptic: vi.fn(),
}));

const { listMessages, sendMessage, toggleReaction } = await import("../api/client");

describe("useMessages", () => {
  const onMarkRead = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(listMessages).mockResolvedValue([]);
  });

  it("loadMessages fetches and reverses messages", async () => {
    const msgs = [
      { id: "m3", content: "third", username: "a", userId: "u1", roomId: "r1", createdAt: "2024-01-03" },
      { id: "m2", content: "second", username: "a", userId: "u1", roomId: "r1", createdAt: "2024-01-02" },
      { id: "m1", content: "first", username: "a", userId: "u1", roomId: "r1", createdAt: "2024-01-01" },
    ];
    vi.mocked(listMessages).mockResolvedValue(msgs);

    const { result } = renderHook(() =>
      useMessages({ roomId: "r1", lastReadMsgId: null, onMarkRead }),
    );

    await act(async () => {});

    expect(result.current.messages).toEqual([msgs[2], msgs[1], msgs[0]]);
    expect(onMarkRead).toHaveBeenCalledWith("r1", "m3");
  });

  it("sets hasMore based on count", async () => {
    const msgs = Array.from({ length: 50 }, (_, i) => ({
      id: `m${i}`, content: `msg ${i}`, username: "a", userId: "u1", roomId: "r1", createdAt: "2024-01-01",
    }));
    vi.mocked(listMessages).mockResolvedValue(msgs);

    const { result } = renderHook(() =>
      useMessages({ roomId: "r1", lastReadMsgId: null, onMarkRead }),
    );

    await act(async () => {});
    expect(result.current.hasMore).toBe(true);
  });

  it("send calls sendMessage and resets sending state", async () => {
    vi.mocked(sendMessage).mockResolvedValue({} as never);
    vi.mocked(listMessages).mockResolvedValue([]);

    const { result } = renderHook(() =>
      useMessages({ roomId: "r1", lastReadMsgId: null, onMarkRead }),
    );

    await act(async () => {});

    await act(async () => {
      await result.current.send("hello world");
    });

    expect(sendMessage).toHaveBeenCalledWith("r1", "hello world");
    expect(result.current.sending).toBe(false);
  });

  it("handleToggleReaction updates reactions on a message", async () => {
    const msgs = [
      { id: "m1", content: "hi", username: "a", userId: "u1", roomId: "r1", createdAt: "2024-01-01" },
    ];
    vi.mocked(listMessages).mockResolvedValue(msgs);
    vi.mocked(toggleReaction).mockResolvedValue({
      added: true,
      reactions: [{ emoji: "👍", count: 1, userIds: ["u1"] }],
    });

    const { result } = renderHook(() =>
      useMessages({ roomId: "r1", lastReadMsgId: null, onMarkRead }),
    );

    await act(async () => {});

    await act(async () => {
      await result.current.handleToggleReaction("m1", "👍");
    });

    expect(result.current.messages[0].reactions).toEqual([
      { emoji: "👍", count: 1, userIds: ["u1"] },
    ]);
  });

  it("loadOlder prepends older messages", async () => {
    const initial = [
      { id: "m2", content: "second", username: "a", userId: "u1", roomId: "r1", createdAt: "2024-01-02" },
    ];
    vi.mocked(listMessages).mockResolvedValue(initial);

    const { result } = renderHook(() =>
      useMessages({ roomId: "r1", lastReadMsgId: null, onMarkRead }),
    );

    await act(async () => {});

    const older = [
      { id: "m1", content: "first", username: "a", userId: "u1", roomId: "r1", createdAt: "2024-01-01" },
    ];
    vi.mocked(listMessages).mockResolvedValue(older);

    await act(async () => {
      await result.current.loadOlder();
    });

    expect(result.current.messages[0].id).toBe("m1");
    expect(result.current.messages[1].id).toBe("m2");
  });
});
