import { renderHook, waitFor } from "@testing-library/react";
import { vi } from "vitest";
import { useRoomMessages } from "./useRoomMessages";
import type { ScopedApi } from "../services/api/client";
import type { Message } from "../types";

vi.mock("../services/websocket/RoomWebSocket", () => ({
  RoomWebSocket: class {
    destroy() {}
  },
}));

function makeMessage(id: string): Message {
  return {
    id,
    roomId: "room_1",
    userId: "user_1",
    username: "root",
    content: "hello",
    createdAt: "2024-01-01T00:00:00Z",
  };
}

function makeApi(messages: Message[]) {
  return {
    listMessages: vi.fn().mockResolvedValue(messages),
    markRoomRead: vi.fn().mockResolvedValue(undefined),
    connectRoomWS: vi.fn(),
  } as unknown as ScopedApi;
}

describe("useRoomMessages", () => {
  it("keeps the room in an initial loading state until the first message fetch settles", async () => {
    const api = makeApi([makeMessage("msg_10")]);
    const onMarkRead = vi.fn();

    const { result } = renderHook(() =>
      useRoomMessages({
        roomId: "room_1",
        api,
        lastReadMsgId: "msg_10",
        onMarkRead,
      }),
    );

    expect(result.current.initialLoading).toBe(true);
    await waitFor(() => expect(result.current.initialLoading).toBe(false));
    expect(result.current.messages).toHaveLength(1);
  });

  it("does not mark the room read when the latest message is already read", async () => {
    const api = makeApi([makeMessage("msg_10")]);
    const onMarkRead = vi.fn();

    renderHook(() =>
      useRoomMessages({
        roomId: "room_1",
        api,
        lastReadMsgId: "msg_10",
        onMarkRead,
      }),
    );

    await waitFor(() => expect(api.listMessages).toHaveBeenCalled());

    expect(onMarkRead).not.toHaveBeenCalled();
    expect(api.markRoomRead).not.toHaveBeenCalled();
  });

  it("marks the room read when the latest message advances the read position", async () => {
    const api = makeApi([makeMessage("msg_11")]);
    const onMarkRead = vi.fn();

    renderHook(() =>
      useRoomMessages({
        roomId: "room_1",
        api,
        lastReadMsgId: "msg_10",
        onMarkRead,
      }),
    );

    await waitFor(() => expect(api.markRoomRead).toHaveBeenCalledWith("room_1", "msg_11"));

    expect(onMarkRead).toHaveBeenCalledWith("room_1", "msg_11");
  });

  it("retries marking read after a failed write when the room is reopened", async () => {
    const api = makeApi([makeMessage("msg_11")]);
    vi.mocked(api.markRoomRead)
      .mockRejectedValueOnce(new Error("temporary failure"))
      .mockResolvedValueOnce(undefined);
    const onMarkRead = vi.fn();

    const first = renderHook(() =>
      useRoomMessages({
        roomId: "room_1",
        api,
        lastReadMsgId: "msg_10",
        onMarkRead,
      }),
    );

    await waitFor(() => expect(api.markRoomRead).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(onMarkRead).not.toHaveBeenCalled());
    first.unmount();

    renderHook(() =>
      useRoomMessages({
        roomId: "room_1",
        api,
        lastReadMsgId: "msg_10",
        onMarkRead,
      }),
    );

    await waitFor(() => expect(api.markRoomRead).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(onMarkRead).toHaveBeenCalledWith("room_1", "msg_11"));
  });
});
