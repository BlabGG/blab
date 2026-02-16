import { renderHook } from "@testing-library/react";
import { act } from "@testing-library/react";
import { useReconnectingWebSocket } from "./useReconnectingWebSocket";

let mockInstances: MockWebSocket[] = [];

class MockWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;

  readyState = MockWebSocket.CONNECTING;
  onopen: ((ev: Event) => void) | null = null;
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onclose: ((ev: CloseEvent) => void) | null = null;
  onerror: ((ev: Event) => void) | null = null;
  url: string;

  constructor(url: string) {
    this.url = url;
    mockInstances.push(this);
  }

  close() {
    this.readyState = MockWebSocket.CLOSED;
  }

  simulateOpen() {
    this.readyState = MockWebSocket.OPEN;
    this.onopen?.(new Event("open"));
  }

  simulateMessage(data: string) {
    this.onmessage?.(new MessageEvent("message", { data }));
  }

  simulateClose() {
    this.onclose?.(new CloseEvent("close"));
  }
}

beforeEach(() => {
  mockInstances = [];
  vi.stubGlobal("WebSocket", MockWebSocket);
  vi.useFakeTimers();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("useReconnectingWebSocket", () => {
  it("calls createSocket on mount", () => {
    const createSocket = vi.fn(() => new WebSocket("ws://test"));
    renderHook(() =>
      useReconnectingWebSocket({ createSocket, onMessage: vi.fn() }, []),
    );
    expect(createSocket).toHaveBeenCalledOnce();
    expect(mockInstances).toHaveLength(1);
  });

  it("calls onMessage when a message arrives", () => {
    const onMessage = vi.fn();
    renderHook(() =>
      useReconnectingWebSocket({
        createSocket: () => new WebSocket("ws://test"),
        onMessage,
      }, []),
    );

    const ws = mockInstances[0];
    act(() => ws.simulateOpen());
    act(() => ws.simulateMessage('{"type":"test"}'));

    expect(onMessage).toHaveBeenCalledOnce();
    expect(onMessage.mock.calls[0][0].data).toBe('{"type":"test"}');
  });

  it("reconnects with backoff after close", () => {
    renderHook(() =>
      useReconnectingWebSocket({
        createSocket: () => new WebSocket("ws://test"),
        onMessage: vi.fn(),
        initialBackoff: 500,
      }, []),
    );

    expect(mockInstances).toHaveLength(1);

    // Simulate close
    act(() => mockInstances[0].simulateClose());

    // Should not reconnect immediately
    expect(mockInstances).toHaveLength(1);

    // After initial backoff
    act(() => vi.advanceTimersByTime(500));
    expect(mockInstances).toHaveLength(2);

    // Close again — backoff doubles
    act(() => mockInstances[1].simulateClose());
    act(() => vi.advanceTimersByTime(500));
    expect(mockInstances).toHaveLength(2); // not yet
    act(() => vi.advanceTimersByTime(500));
    expect(mockInstances).toHaveLength(3); // now at 1000ms
  });

  it("cleans up on unmount (close called, no reconnect timer fires)", () => {
    const { unmount } = renderHook(() =>
      useReconnectingWebSocket({
        createSocket: () => new WebSocket("ws://test"),
        onMessage: vi.fn(),
      }, []),
    );

    const ws = mockInstances[0];
    act(() => ws.simulateOpen());

    unmount();
    expect(ws.readyState).toBe(MockWebSocket.CLOSED);

    // Advance timers — no new connections should be created
    act(() => vi.advanceTimersByTime(60000));
    expect(mockInstances).toHaveLength(1);
  });

  it("respects enabled: false", () => {
    renderHook(() =>
      useReconnectingWebSocket({
        createSocket: () => new WebSocket("ws://test"),
        onMessage: vi.fn(),
        enabled: false,
      }, []),
    );
    expect(mockInstances).toHaveLength(0);
  });

  it("resets backoff after successful open", () => {
    renderHook(() =>
      useReconnectingWebSocket({
        createSocket: () => new WebSocket("ws://test"),
        onMessage: vi.fn(),
        initialBackoff: 500,
      }, []),
    );

    // Close and reconnect (backoff = 500)
    act(() => mockInstances[0].simulateClose());
    act(() => vi.advanceTimersByTime(500));
    expect(mockInstances).toHaveLength(2);

    // Open the new one (resets backoff)
    act(() => mockInstances[1].simulateOpen());

    // Close again — backoff should be back to 500, not 1000
    act(() => mockInstances[1].simulateClose());
    act(() => vi.advanceTimersByTime(500));
    expect(mockInstances).toHaveLength(3);
  });
});
