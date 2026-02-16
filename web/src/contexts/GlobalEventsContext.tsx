import { createContext, useContext, useRef, useState, useCallback } from "react";
import type { ReactNode } from "react";
import type { ServerEventMap } from "../types";
import { useReconnectingWebSocket } from "../hooks/useReconnectingWebSocket";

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

  useReconnectingWebSocket({
    createSocket: () => {
      let wsUrl: string;
      if (serverUrl && token) {
        const url = new URL(serverUrl);
        const proto = url.protocol === "https:" ? "wss:" : "ws:";
        wsUrl = `${proto}//${url.host}/api/events?token=${encodeURIComponent(token)}`;
      } else {
        const proto = location.protocol === "https:" ? "wss:" : "ws:";
        wsUrl = `${proto}//${location.host}/api/events`;
      }
      return new WebSocket(wsUrl);
    },
    onMessage: (e) => {
      try {
        const envelope: EventEnvelope = JSON.parse(e.data);
        const handlers = listenersRef.current.get(envelope.type);
        if (handlers) {
          handlers.forEach((h) => h(envelope.payload));
        }
      } catch {
        // ignore malformed messages
      }
    },
    onOpen: () => {
      setReconnectCount((c) => c + 1);
    },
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
