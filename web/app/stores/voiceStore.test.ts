import type { Room } from "../types";
import { browserLiveKitWsUrl, useVoiceStore } from "./voiceStore";

const room: Room = {
  id: "voice-1",
  name: "Voice",
  type: "voice",
  position: 0,
  createdAt: "2026-01-01T00:00:00Z",
};

function okJson(data: unknown) {
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function noContent() {
  return new Response(null, { status: 204 });
}

beforeEach(() => {
  useVoiceStore.setState({
    voiceRoom: null,
    token: null,
    wsUrl: null,
    connecting: false,
    error: "",
    suppressedAutoJoinRoomId: null,
  });
});

afterEach(async () => {
  await useVoiceStore.getState().leaveVoice();
  vi.unstubAllGlobals();
});

describe("browserLiveKitWsUrl", () => {
  it("strips the native /rtc path before passing the URL to LiveKit JS", () => {
    expect(browserLiveKitWsUrl("wss://app.blab.test/rtc", "https://abc.blab.test")).toBe(
      "wss://app.blab.test"
    );
  });

  it("keeps direct LiveKit origins unchanged", () => {
    expect(browserLiveKitWsUrl("ws://localhost:7880", "https://abc.blab.test")).toBe(
      "ws://localhost:7880"
    );
  });

  it("falls back to the current server origin when no token URL is provided", () => {
    expect(browserLiveKitWsUrl("", "https://abc.blab.test")).toBe("wss://abc.blab.test");
  });
});

describe("voice leave", () => {
  it("announces voice presence only after the LiveKit room connects", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "https://abc.blab.test/api/token") {
        return okJson({ token: "livekit-token", wsUrl: "wss://livekit.blab.test" });
      }
      if (url.includes("/voice-join") || url.includes("/voice-leave")) {
        return noContent();
      }
      return new Response("not found", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    useVoiceStore.getState().joinVoice(room, "https://abc.blab.test", "auth-token");
    await vi.waitFor(() => expect(useVoiceStore.getState().token).toBe("livekit-token"));

    expect(fetchMock.mock.calls.some(([input]) => String(input).includes("/voice-join"))).toBe(false);

    useVoiceStore.getState().handleConnected();

    await vi.waitFor(() => {
      expect(fetchMock.mock.calls.some(([input]) => String(input).includes("/voice-join"))).toBe(true);
    });
  });

  it("clears local voice state immediately and waits for the stable leave request", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
      const url = String(input);
      if (url === "https://abc.blab.test/api/token") {
        return okJson({ token: "livekit-token", wsUrl: "wss://livekit.blab.test" });
      }
      if (url === "https://abc.blab.test/api/rooms/voice-1/voice-join") {
        return noContent();
      }
      if (url === "https://abc.blab.test/api/rooms/voice-1/voice-leave") {
        await new Promise((resolve) => setTimeout(resolve, 0));
        return noContent();
      }
      return new Response("not found", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    useVoiceStore.getState().joinVoice(room, "https://abc.blab.test", "auth-token");
    await vi.waitFor(() => expect(useVoiceStore.getState().connecting).toBe(false));

    const leavePromise = useVoiceStore.getState().leaveVoice();

    expect(useVoiceStore.getState()).toMatchObject({
      voiceRoom: null,
      token: null,
      wsUrl: null,
      connecting: false,
    });

    await leavePromise;
    const leaveCall = fetchMock.mock.calls.find(([input]) =>
      String(input).endsWith("/api/rooms/voice-1/voice-leave")
    );

    expect(leaveCall?.[0]).toBe("https://abc.blab.test/api/rooms/voice-1/voice-leave");
    expect(leaveCall?.[1]?.headers).toEqual(expect.objectContaining({
      Authorization: "Bearer auth-token",
    }));
  });

  it("clears stale LiveKit credentials while a new room token is loading", async () => {
    const nextRoom: Room = { ...room, id: "voice-2", name: "Next Voice" };
    let resolveNextToken: (res: Response) => void = () => {};
    const nextTokenPromise = new Promise<Response>((resolve) => {
      resolveNextToken = resolve;
    });
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "https://abc.blab.test/api/token") {
        const stateRoom = useVoiceStore.getState().voiceRoom;
        if (stateRoom?.id === nextRoom.id) return nextTokenPromise;
        return okJson({ token: "first-livekit-token", wsUrl: "wss://livekit.blab.test" });
      }
      if (url.includes("/voice-join") || url.includes("/voice-leave")) {
        return noContent();
      }
      return new Response("not found", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    useVoiceStore.getState().joinVoice(room, "https://abc.blab.test", "auth-token");
    await vi.waitFor(() => expect(useVoiceStore.getState().token).toBe("first-livekit-token"));

    useVoiceStore.getState().joinVoice(nextRoom, "https://abc.blab.test", "auth-token");

    expect(useVoiceStore.getState()).toMatchObject({
      voiceRoom: nextRoom,
      token: null,
      wsUrl: null,
      connecting: true,
    });

    resolveNextToken(okJson({ token: "second-livekit-token", wsUrl: "wss://livekit.blab.test" }));
    await vi.waitFor(() => expect(useVoiceStore.getState().token).toBe("second-livekit-token"));
  });
});

describe("auto-join suppression", () => {
  it("keeps an intentional leave suppressed until the route clears it", async () => {
    useVoiceStore.getState().suppressAutoJoin(room.id);
    await useVoiceStore.getState().leaveVoice();

    expect(useVoiceStore.getState().suppressedAutoJoinRoomId).toBe(room.id);

    useVoiceStore.getState().clearAutoJoinSuppression();
    expect(useVoiceStore.getState().suppressedAutoJoinRoomId).toBeNull();
  });
});
