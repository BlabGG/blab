import { useState, useEffect } from "react";
import type { SavedServer, User } from "../types";
import { ServerApiClient } from "../api/serverClient";
import { _setActiveClient } from "../api/client";
import { getMe, logout } from "../api/client";
import { logError } from "../utils/logger";
import { VoiceProvider } from "./VoiceContext";
import { GlobalEventsProvider } from "../contexts/GlobalEventsContext";
import { ActiveServerContext } from "../contexts/ActiveServerContext";
import AppInner from "./AppInner";
import ErrorBoundary from "./ErrorBoundary";
import { useMultiServer } from "../contexts/MultiServerContext";

interface Props {
  server: SavedServer;
  onAddServer: () => void;
}

export default function ActiveServerShell({ server, onAddServer }: Props) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const { updateServer, removeServer } = useMultiServer();

  useEffect(() => {
    // Set up the active client for this server
    const client = new ServerApiClient(server.url, server.token);
    _setActiveClient(client);

    getMe()
      .then((u) => {
        setUser(u);
        updateServer(server.url, {
          username: u.username,
          userId: u.id,
          avatarUrl: u.avatarUrl,
        });
      })
      .catch((e) => {
        logError("ActiveServer.getMe", e);
        setUser(null);
      })
      .finally(() => setLoading(false));

    return () => {
      _setActiveClient(null);
    };
  }, [server.url, server.token]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleLogout = () => {
    logout().catch((e) => logError("ActiveServer.logout", e));
    removeServer(server.url);
  };

  if (loading) {
    return (
      <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: "var(--text-muted)" }}>
        <p>Connecting to {server.name}...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 12 }}>
        <p style={{ color: "var(--text-muted)" }}>Session expired for {server.name}</p>
        <button
          onClick={() => removeServer(server.url)}
          style={{ background: "var(--accent)", color: "white", padding: "9px 16px", borderRadius: "var(--radius-sm)", fontSize: 14, fontWeight: 600 }}
        >
          Remove Server
        </button>
      </div>
    );
  }

  return (
    <ActiveServerContext.Provider value={{ serverUrl: server.url, token: server.token }}>
      <VoiceProvider>
        <GlobalEventsProvider serverUrl={server.url} token={server.token}>
          <ErrorBoundary>
            <AppInner user={user} onLogout={handleLogout} onUserUpdate={setUser} onAddServer={onAddServer} />
          </ErrorBoundary>
        </GlobalEventsProvider>
      </VoiceProvider>
    </ActiveServerContext.Provider>
  );
}
