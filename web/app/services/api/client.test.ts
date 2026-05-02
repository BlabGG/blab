import { ServerApiClient, ServerNetworkError } from "./client";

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
});
