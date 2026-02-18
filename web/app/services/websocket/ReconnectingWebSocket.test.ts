import type { Mock } from "vitest";
import { ReconnectingWebSocket } from "./ReconnectingWebSocket";

// Minimal mock WebSocket that lets us control open/close/message events
class MockWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;

  readyState = MockWebSocket.CONNECTING;
  onopen: ((ev: Event) => void) | null = null;
  onclose: ((ev: CloseEvent) => void) | null = null;
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onerror: ((ev: Event) => void) | null = null;
  closeCalled = false;

  close() {
    this.closeCalled = true;
    this.readyState = MockWebSocket.CLOSED;
    // Trigger onclose if set (simulates browser behavior)
    if (this.onclose) {
      this.onclose(new CloseEvent("close"));
    }
  }

  // Test helpers
  simulateOpen() {
    this.readyState = MockWebSocket.OPEN;
    this.onopen?.(new Event("open"));
  }

  simulateMessage(data: string) {
    this.onmessage?.(new MessageEvent("message", { data }));
  }

  simulateClose() {
    this.readyState = MockWebSocket.CLOSED;
    this.onclose?.(new CloseEvent("close"));
  }

  simulateError() {
    this.onerror?.(new Event("error"));
  }
}

// Replace global WebSocket constants used by the class
Object.defineProperty(globalThis, "WebSocket", {
  value: MockWebSocket,
  writable: true,
  configurable: true,
});

describe("ReconnectingWebSocket", () => {
  let sockets: MockWebSocket[];
  let createSocket: Mock<() => WebSocket>;
  let onMessage: Mock<(event: MessageEvent) => void>;
  let onOpen: Mock<() => void>;

  beforeEach(() => {
    vi.useFakeTimers();
    sockets = [];
    createSocket = vi.fn(() => {
      const ws = new MockWebSocket();
      sockets.push(ws);
      return ws as unknown as WebSocket;
    });
    onMessage = vi.fn();
    onOpen = vi.fn();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("creates a socket immediately on construction", () => {
    new ReconnectingWebSocket({ createSocket, onMessage });
    expect(createSocket).toHaveBeenCalledTimes(1);
    expect(sockets).toHaveLength(1);
  });

  it("calls onOpen when socket connects", () => {
    new ReconnectingWebSocket({ createSocket, onMessage, onOpen });
    sockets[0].simulateOpen();
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("forwards messages via onMessage callback", () => {
    new ReconnectingWebSocket({ createSocket, onMessage });
    sockets[0].simulateOpen();
    sockets[0].simulateMessage('{"type":"hello"}');
    expect(onMessage).toHaveBeenCalledTimes(1);
    expect(onMessage.mock.calls[0][0].data).toBe('{"type":"hello"}');
  });

  it("reconnects after close with exponential backoff", () => {
    new ReconnectingWebSocket({
      createSocket,
      onMessage,
      initialBackoff: 100,
      maxBackoff: 1000,
    });

    // First socket closes
    sockets[0].simulateOpen();
    sockets[0].simulateClose();

    // Not reconnected yet
    expect(sockets).toHaveLength(1);

    // Advance past initial backoff
    vi.advanceTimersByTime(100);
    expect(sockets).toHaveLength(2);

    // Second socket closes WITHOUT opening (backoff stays doubled at 200)
    sockets[1].simulateClose();

    vi.advanceTimersByTime(100);
    expect(sockets).toHaveLength(2); // Not yet - needs 200ms

    vi.advanceTimersByTime(100);
    expect(sockets).toHaveLength(3); // Now reconnected at 200ms
  });

  it("resets backoff after successful connection", () => {
    new ReconnectingWebSocket({
      createSocket,
      onMessage,
      initialBackoff: 100,
      maxBackoff: 1000,
    });

    // Close and reconnect to increase backoff
    sockets[0].simulateOpen();
    sockets[0].simulateClose();
    vi.advanceTimersByTime(100);

    // Second socket opens successfully, resetting backoff
    sockets[1].simulateOpen();
    sockets[1].simulateClose();

    // Backoff should be reset to 100 (not 200)
    vi.advanceTimersByTime(100);
    expect(sockets).toHaveLength(3);
  });

  it("caps backoff at maxBackoff", () => {
    new ReconnectingWebSocket({
      createSocket,
      onMessage,
      initialBackoff: 500,
      maxBackoff: 1000,
    });

    // Close without opening (backoff: 500)
    sockets[0].simulateClose();
    vi.advanceTimersByTime(500);
    expect(sockets).toHaveLength(2);

    // Close again (backoff: 1000)
    sockets[1].simulateClose();
    vi.advanceTimersByTime(1000);
    expect(sockets).toHaveLength(3);

    // Close again (backoff should stay at 1000, not grow to 2000)
    sockets[2].simulateClose();
    vi.advanceTimersByTime(1000);
    expect(sockets).toHaveLength(4);
  });

  it("closes socket on error (which triggers reconnect via onclose)", () => {
    new ReconnectingWebSocket({
      createSocket,
      onMessage,
      initialBackoff: 100,
    });
    sockets[0].simulateError();

    // Error calls close() which triggers onclose, which schedules reconnect
    expect(sockets[0].closeCalled).toBe(true);
    vi.advanceTimersByTime(100);
    expect(sockets).toHaveLength(2);
  });

  it("destroy stops reconnection attempts", () => {
    const rws = new ReconnectingWebSocket({
      createSocket,
      onMessage,
      initialBackoff: 100,
    });

    sockets[0].simulateOpen();
    sockets[0].simulateClose();
    rws.destroy();

    // Advance past backoff - should NOT create a new socket
    vi.advanceTimersByTime(200);
    expect(sockets).toHaveLength(1);
  });

  it("destroy closes an open socket", () => {
    const rws = new ReconnectingWebSocket({ createSocket, onMessage });
    sockets[0].simulateOpen();
    rws.destroy();
    expect(sockets[0].closeCalled).toBe(true);
  });

  it("does not call onOpen if destroyed before socket opens", () => {
    const rws = new ReconnectingWebSocket({ createSocket, onMessage, onOpen });
    rws.destroy();
    sockets[0].simulateOpen();
    expect(onOpen).not.toHaveBeenCalled();
    // It should close the socket that opened after destroy
    expect(sockets[0].closeCalled).toBe(true);
  });

  it("uses default backoff values when not specified", () => {
    new ReconnectingWebSocket({ createSocket, onMessage });
    sockets[0].simulateClose();

    // Default initialBackoff is 1000
    vi.advanceTimersByTime(999);
    expect(sockets).toHaveLength(1);

    vi.advanceTimersByTime(1);
    expect(sockets).toHaveLength(2);
  });
});
