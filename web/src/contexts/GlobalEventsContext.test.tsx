import { render, act } from "@testing-library/react";
import { GlobalEventsProvider, useGlobalEvents } from "./GlobalEventsContext";

// Mock WebSocket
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

  simulateMessage(data: unknown) {
    this.onmessage?.(new MessageEvent("message", { data: JSON.stringify(data) }));
  }
}

beforeEach(() => {
  mockInstances = [];
  vi.stubGlobal("WebSocket", MockWebSocket);
});

afterEach(() => {
  vi.restoreAllMocks();
});

function TestConsumer({ onEvents }: { onEvents: (ctx: ReturnType<typeof useGlobalEvents>) => void }) {
  const ctx = useGlobalEvents();
  onEvents(ctx);
  return null;
}

describe("GlobalEventsContext", () => {
  it("delivers typed events to listeners", () => {
    let ctx: ReturnType<typeof useGlobalEvents> | null = null;

    render(
      <GlobalEventsProvider>
        <TestConsumer onEvents={(c) => { ctx = c; }} />
      </GlobalEventsProvider>,
    );

    expect(ctx).not.toBeNull();
    const received: unknown[] = [];

    act(() => {
      ctx!.addListener("new_message", (payload) => {
        received.push(payload);
      });
    });

    // Simulate WS open and message
    const ws = mockInstances[0];
    act(() => {
      ws.simulateOpen();
      ws.simulateMessage({
        type: "new_message",
        payload: { roomId: "r1", msgId: "msg_1", userId: "u1" },
      });
    });

    expect(received).toHaveLength(1);
    expect(received[0]).toEqual({ roomId: "r1", msgId: "msg_1", userId: "u1" });
  });

  it("unsubscribe removes listener", () => {
    let ctx: ReturnType<typeof useGlobalEvents> | null = null;

    render(
      <GlobalEventsProvider>
        <TestConsumer onEvents={(c) => { ctx = c; }} />
      </GlobalEventsProvider>,
    );

    const received: unknown[] = [];
    let unsub: () => void;

    act(() => {
      unsub = ctx!.addListener("room_created", (payload) => {
        received.push(payload);
      });
    });

    const ws = mockInstances[0];
    act(() => ws.simulateOpen());

    // First message should be received
    act(() => {
      ws.simulateMessage({
        type: "room_created",
        payload: { id: "r1", name: "test", type: "text", position: 0, createdAt: "" },
      });
    });
    expect(received).toHaveLength(1);

    // Unsubscribe
    act(() => unsub());

    // Second message should NOT be received
    act(() => {
      ws.simulateMessage({
        type: "room_created",
        payload: { id: "r2", name: "test2", type: "text", position: 1, createdAt: "" },
      });
    });
    expect(received).toHaveLength(1);
  });
});
