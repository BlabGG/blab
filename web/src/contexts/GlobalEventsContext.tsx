import { createContext, useContext, useEffect, useRef, useState, useCallback } from "react";
import type { ReactNode } from "react";

interface EventEnvelope {
  type: string;
  payload: unknown;
}

type EventHandler = (payload: unknown) => void;

interface GlobalEventsContextValue {
  addListener: (type: string, handler: EventHandler) => () => void;
  reconnectCount: number;
}

const GlobalEventsContext = createContext<GlobalEventsContextValue | null>(null);

export function useGlobalEvents() {
  const ctx = useContext(GlobalEventsContext);
  if (!ctx) throw new Error("useGlobalEvents must be used within GlobalEventsProvider");
  return ctx;
}

export function GlobalEventsProvider({ children }: { children: ReactNode }) {
  const [reconnectCount, setReconnectCount] = useState(0);
  const listenersRef = useRef<Map<string, Set<EventHandler>>>(new Map());
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout>>();
  const backoffRef = useRef(1000);

  useEffect(() => {
    let unmounted = false;

    function connect() {
      if (unmounted) return;

      const proto = location.protocol === "https:" ? "wss:" : "ws:";
      const ws = new WebSocket(`${proto}//${location.host}/api/events`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (unmounted) {
          ws.close();
          return;
        }
        backoffRef.current = 1000;
        setReconnectCount((c) => c + 1);
      };

      ws.onmessage = (e) => {
        try {
          const envelope: EventEnvelope = JSON.parse(e.data);
          const handlers = listenersRef.current.get(envelope.type);
          if (handlers) {
            handlers.forEach((h) => h(envelope.payload));
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        if (unmounted) return;
        const delay = backoffRef.current;
        backoffRef.current = Math.min(delay * 2, 30000);
        reconnectTimer.current = setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws.close();
      };
    }

    connect();

    return () => {
      unmounted = true;
      clearTimeout(reconnectTimer.current);
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.close();
      }
      // If still CONNECTING, the onopen handler will close it
    };
  }, []);

  const addListener = useCallback((type: string, handler: EventHandler) => {
    if (!listenersRef.current.has(type)) {
      listenersRef.current.set(type, new Set());
    }
    listenersRef.current.get(type)!.add(handler);

    return () => {
      const set = listenersRef.current.get(type);
      if (set) {
        set.delete(handler);
        if (set.size === 0) listenersRef.current.delete(type);
      }
    };
  }, []);

  return (
    <GlobalEventsContext.Provider value={{ addListener, reconnectCount }}>
      {children}
    </GlobalEventsContext.Provider>
  );
}
