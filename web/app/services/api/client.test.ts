import { createScopedApi, ServerApiClient, ServerNetworkError } from "./client";

describe("ServerApiClient", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("wraps fetch failures in a stable network error", async () => {
    const originalError = new TypeError("Load failed");
    vi.spyOn(globalThis, "fetch").mockRejectedValue(originalError);

    const client = new ServerApiClient("http://offline.example", "token");

    await expect(client.request("/auth/me")).rejects.toMatchObject({
      name: "ServerNetworkError",
      message: "Server unreachable",
      serverUrl: "http://offline.example",
      originalError,
    } satisfies Partial<ServerNetworkError>);
  });

  it("sends message attachments as multipart form data", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({
      id: "msg_1",
      roomId: "room_1",
      userId: "user_1",
      username: "alice",
      content: "hello",
      createdAt: "2024-01-01T00:00:00Z",
    }), { status: 201, headers: { "Content-Type": "application/json" } }));

    const client = new ServerApiClient("http://chat.example", "token");
    const api = createScopedApi(client);
    const file = new File(["data"], "photo.png", { type: "image/png" });

    await api.sendMessage("room_1", "hello", [file]);

    expect(fetch).toHaveBeenCalledWith(
      "http://chat.example/api/rooms/room_1/messages",
      expect.objectContaining({
        method: "POST",
        body: expect.any(FormData),
      }),
    );
    const body = vi.mocked(fetch).mock.calls[0][1]?.body as FormData;
    expect(body.get("content")).toBe("hello");
    expect(body.getAll("attachments")).toEqual([file]);
  });
});
