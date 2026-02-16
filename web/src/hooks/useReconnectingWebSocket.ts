import { useEffect, useRef } from "react";

interface Options {
  createSocket: () => WebSocket;
  onMessage: (event: MessageEvent) => void;
  onOpen?: () => void;
  initialBackoff?: number;
  maxBackoff?: number;
  enabled?: boolean;
}

export function useReconnectingWebSocket(
  options: Options,
  deps: unknown[],
) {
  const optionsRef = useRef(options);
  optionsRef.current = options;

  useEffect(() => {
    const { enabled = true } = optionsRef.current;
    if (!enabled) return;

    let unmounted = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout>;
    let backoff = optionsRef.current.initialBackoff ?? 1000;
    const maxBackoff = optionsRef.current.maxBackoff ?? 30000;

    function connect() {
      if (unmounted) return;
      ws = optionsRef.current.createSocket();

      ws.onopen = () => {
        if (unmounted) {
          ws!.close();
          return;
        }
        backoff = optionsRef.current.initialBackoff ?? 1000;
        optionsRef.current.onOpen?.();
      };

      ws.onmessage = (e) => {
        optionsRef.current.onMessage(e);
      };

      ws.onclose = () => {
        if (unmounted) return;
        const delay = backoff;
        backoff = Math.min(backoff * 2, maxBackoff);
        reconnectTimer = setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws!.close();
      };
    }

    connect();

    return () => {
      unmounted = true;
      clearTimeout(reconnectTimer);
      if (ws) {
        if (ws.readyState === WebSocket.CONNECTING) {
          ws.onmessage = null;
          ws.onclose = null;
          ws.onopen = () => ws!.close();
        } else {
          ws.close();
        }
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
