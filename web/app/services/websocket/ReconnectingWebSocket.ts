import { addSentryBreadcrumb } from "../../observability/sentry";

export interface ReconnectingWebSocketOptions {
  createSocket: () => WebSocket;
  onMessage: (event: MessageEvent) => void;
  onOpen?: () => void;
  name?: string;
  initialBackoff?: number;
  maxBackoff?: number;
}

export class ReconnectingWebSocket {
  private options: ReconnectingWebSocketOptions;
  private ws: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  private backoff: number;
  private maxBackoff: number;
  private destroyed = false;

  constructor(options: ReconnectingWebSocketOptions) {
    this.options = options;
    this.backoff = options.initialBackoff ?? 1000;
    this.maxBackoff = options.maxBackoff ?? 30000;
    this.connect();
  }

  private connect() {
    if (this.destroyed) return;
    const ws = this.options.createSocket();
    this.ws = ws;

    ws.onopen = () => {
      if (this.destroyed) {
        ws.close();
        return;
      }
      this.backoff = this.options.initialBackoff ?? 1000;
      addSentryBreadcrumb({
        category: "websocket",
        level: "info",
        message: "connected",
        data: { name: this.options.name },
      });
      this.options.onOpen?.();
    };

    ws.onmessage = (e) => {
      this.options.onMessage(e);
    };

    ws.onclose = () => {
      if (this.destroyed) return;
      const delay = this.backoff;
      this.backoff = Math.min(this.backoff * 2, this.maxBackoff);
      addSentryBreadcrumb({
        category: "websocket",
        level: "warning",
        message: "closed; reconnect scheduled",
        data: { name: this.options.name, delay },
      });
      this.reconnectTimer = setTimeout(() => this.connect(), delay);
    };

    ws.onerror = () => {
      addSentryBreadcrumb({
        category: "websocket",
        level: "error",
        message: "socket error",
        data: { name: this.options.name },
      });
      ws.close();
    };
  }

  destroy() {
    this.destroyed = true;
    clearTimeout(this.reconnectTimer);
    if (this.ws) {
      if (this.ws.readyState === WebSocket.CONNECTING) {
        this.ws.onmessage = null;
        this.ws.onclose = null;
        this.ws.onopen = () => this.ws!.close();
      } else {
        this.ws.close();
      }
    }
  }
}
