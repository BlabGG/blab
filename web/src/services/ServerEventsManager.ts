import { ServerApiClient } from "../api/serverClient";
import { logError } from "../utils/logger";
import type { SavedServer } from "../types";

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

  setActiveUrl(url: string | null) {
    this.activeUrl = url;
  }

  // Connect to all servers except the active one (active server uses GlobalEventsProvider)
  sync(servers: SavedServer[], activeUrl: string | null) {
    this.activeUrl = activeUrl;

    // Remove connections for servers that are no longer in the list or are now active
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
      };

      ws.onmessage = (e) => {
        try {
          const envelope = JSON.parse(e.data);
          if (envelope.type === "new_message") {
            // Only flag unread for non-active servers
            if (server.url !== this.activeUrl) {
              this.onUnread(server.url, true);
            }
          }
        } catch (e) { logError("ServerEvents.parse", e); }
      };

      ws.onclose = () => {
        if (conn.unmounted) return;
        const delay = conn.backoff;
        conn.backoff = Math.min(delay * 2, 30000);
        conn.reconnectTimer = setTimeout(doConnect, delay);
      };

      ws.onerror = () => {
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
