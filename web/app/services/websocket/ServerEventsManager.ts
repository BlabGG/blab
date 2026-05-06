import { ServerApiClient } from "../api/client";
import { logError } from "../../utils/logger";
import type { SavedServer } from "../../types";
import { addSentryBreadcrumb } from "../../observability/sentry";

type UnreadCallback = (serverUrl: string, hasUnread: boolean) => void;

interface ServerConnection {
  ws: WebSocket;
  reconnectTimer?: ReturnType<typeof setTimeout>;
  backoff: number;
  unmounted: boolean;
}

export class ServerEventsManager {
  private connections = new Map<string, ServerConnection>();
  private onUnread: UnreadCallback;
  private activeUrl: string | null = null;

  constructor(onUnread: UnreadCallback) {
    this.onUnread = onUnread;
  }

  sync(servers: SavedServer[], activeUrl: string | null) {
    this.activeUrl = activeUrl;

    // Remove connections for servers no longer in list or now active
    for (const [url, conn] of this.connections) {
      if (!servers.find((s) => s.url === url) || url === activeUrl) {
        conn.unmounted = true;
        clearTimeout(conn.reconnectTimer);
        if (conn.ws.readyState === WebSocket.OPEN) {
          conn.ws.close();
        }
        this.connections.delete(url);
      }
    }

    // Add connections for non-active servers
    for (const server of servers) {
      if (server.url === activeUrl) continue;
      if (!server.token) continue;
      if (this.connections.has(server.url)) continue;
      this.connect(server);
    }
  }

  private connect(server: SavedServer) {
    const conn: ServerConnection = {
      ws: null!,
      backoff: 1000,
      unmounted: false,
    };
    this.connections.set(server.url, conn);

    const doConnect = () => {
      if (conn.unmounted) return;

      const client = new ServerApiClient(server.url, server.token);
      const ws = client.connectEventsWS();
      conn.ws = ws;

      ws.onopen = () => {
        if (conn.unmounted) {
          ws.close();
          return;
        }
        conn.backoff = 1000;
        addSentryBreadcrumb({
          category: "websocket",
          level: "info",
          message: "background server connected",
          data: { serverUrl: server.url },
        });
      };

      ws.onmessage = (e) => {
        try {
          const envelope = JSON.parse(e.data);
          if (envelope.type === "new_message") {
            if (server.url !== this.activeUrl) {
              this.onUnread(server.url, true);
            }
          }
        } catch (e) {
          logError("ServerEvents.parse", e);
        }
      };

      ws.onclose = () => {
        if (conn.unmounted) return;
        const delay = conn.backoff;
        conn.backoff = Math.min(delay * 2, 30000);
        addSentryBreadcrumb({
          category: "websocket",
          level: "warning",
          message: "background server closed; reconnect scheduled",
          data: { serverUrl: server.url, delay },
        });
        conn.reconnectTimer = setTimeout(doConnect, delay);
      };

      ws.onerror = () => {
        addSentryBreadcrumb({
          category: "websocket",
          level: "error",
          message: "background server socket error",
          data: { serverUrl: server.url },
        });
        ws.close();
      };
    };

    doConnect();
  }

  destroy() {
    for (const [, conn] of this.connections) {
      conn.unmounted = true;
      clearTimeout(conn.reconnectTimer);
      if (conn.ws && conn.ws.readyState === WebSocket.OPEN) {
        conn.ws.close();
      }
    }
    this.connections.clear();
  }
}
