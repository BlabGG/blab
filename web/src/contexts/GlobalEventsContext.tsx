import { createContext, useContext, useEffect, useRef, useState, useCallback } from "react";
import type { ReactNode } from "react";
import type { ServerEventMap } from "../types";

interface EventEnvelope {
  type: string;
  payload: unknown;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyHandler = (payload: any) => void;

interface GlobalEventsContextValue {
  addListener: <K extends keyof ServerEventMap>(type: K, handler: (payload: ServerEventMap[K]) => void) => () => void;
  reconnectCount: number;
}

const GlobalEventsContext = createContext<GlobalEventsContextValue | null>(null);

export function useGlobalEvents() {
  const ctx = useContext(GlobalEventsContext);
  if (!ctx) throw new Error("useGlobalEvents must be used within GlobalEventsProvider");
  return ctx;
}

interface ProviderProps {
  children: ReactNode;
  serverUrl?: string;
  token?: string;
}

export function GlobalEventsProvider({ children, serverUrl, token }: ProviderProps) {
  const [reconnectCount, setReconnectCount] = useState(0);
  const listenersRef = useRef<Map<string, Set<AnyHandler>>>(new Map());
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const backoffRef = useRef(1000);

  useEffect(() => {
    let unmounted = false;

    function connect() {
      if (unmounted) return;

      let wsUrl: string;
      if (serverUrl && token) {
        const url = new URL(serverUrl);
        const proto = url.protocol === "https:" ? "wss:" : "ws:";
        wsUrl = `${proto}//${url.host}/api/events?token=${encodeURIComponent(token)}`;
      } else {
        const proto = location.protocol === "https:" ? "wss:" : "ws:";
        wsUrl = `${proto}//${location.host}/api/events`;
      }
      const ws = new WebSocket(wsUrl);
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
  }, [serverUrl, token]);

  const addListener = useCallback(<K extends keyof ServerEventMap>(type: K, handler: (payload: ServerEventMap[K]) => void) => {
    const key = type as string;
    if (!listenersRef.current.has(key)) {
      listenersRef.current.set(key, new Set());
    }
    listenersRef.current.get(key)!.add(handler as AnyHandler);

    return () => {
      const set = listenersRef.current.get(key);
      if (set) {
        set.delete(handler as AnyHandler);
        if (set.size === 0) listenersRef.current.delete(key);
      }
    };
  }, []);

  return (
    <GlobalEventsContext.Provider value={{ addListener, reconnectCount }}>
      {children}
    </GlobalEventsContext.Provider>
  );
}
