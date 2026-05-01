import { browserLiveKitWsUrl } from "./voiceStore";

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
