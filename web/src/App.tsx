import { useState, useEffect, useRef } from "react";
import type { SavedServer } from "./types";
import { getMe, tokenExchange } from "./api/client";
import { logError } from "./utils/logger";
import { MultiServerProvider, useMultiServer } from "./contexts/MultiServerContext";
import { ServerEventsManager } from "./services/ServerEventsManager";
import ActiveServerShell from "./components/ActiveServerShell";
import ServerList from "./components/ServerList";
import AddServerModal from "./components/AddServerModal";

const STORAGE_KEY = "banter_servers";

export default function App() {
  const [migrationDone, setMigrationDone] = useState(false);
  const [showInitialAdd, setShowInitialAdd] = useState(false);

  // Migration: if no saved servers but a same-origin cookie session exists,
  // migrate to token-based storage automatically.
  useEffect(() => {
    const raw = localStorage.getItem(STORAGE_KEY);
    const existing: SavedServer[] = raw ? JSON.parse(raw) : [];

    if (existing.length > 0) {
      setMigrationDone(true);
      return;
    }

    // Try same-origin cookie auth
    getMe()
      .then(async (user) => {
        // Cookie session exists — get a token
        const { token } = await tokenExchange();
        const serverUrl = window.location.origin;

        // Fetch server name
        let name = "Banter";
        try {
          const res = await fetch(`${serverUrl}/api/server-info`);
          if (res.ok) {
            const info = await res.json();
            name = info.name || name;
          }
        } catch (e) { logError("App.fetchServerInfo", e); }

        const server: SavedServer = {
          url: serverUrl,
          name,
          token,
          username: user.username,
          userId: user.id,
          avatarUrl: user.avatarUrl,
          order: 0,
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify([server]));
        setMigrationDone(true);
      })
      .catch((e) => {
        logError("App.cookieMigration", e);
        setShowInitialAdd(true);
        setMigrationDone(true);
      });
  }, []);

  if (!migrationDone) {
    return (
      <div style={styles.loading}>
        <p>Loading...</p>
      </div>
    );
  }

  if (showInitialAdd) {
    return (
      <MultiServerProvider>
        <InitialSetup onDone={() => setShowInitialAdd(false)} />
      </MultiServerProvider>
    );
  }

  return (
    <MultiServerProvider>
      <AppShell />
    </MultiServerProvider>
  );
}

function InitialSetup({ onDone }: { onDone: () => void }) {
  const { servers } = useMultiServer();

  useEffect(() => {
    if (servers.length > 0) onDone();
  }, [servers, onDone]);

  return <AddServerModal onClose={() => {}} isInitial />;
}

function AppShell() {
  const { servers, activeServerUrl, setServerUnread } = useMultiServer();
  const [showAddModal, setShowAddModal] = useState(false);
  const [isMobile, setIsMobile] = useState(() => window.innerWidth < 768);
  const eventsManagerRef = useRef<ServerEventsManager | null>(null);

  const activeServer = servers.find((s) => s.url === activeServerUrl) ?? null;

  // Manage background WebSocket connections for unread tracking
  useEffect(() => {
    if (!eventsManagerRef.current) {
      eventsManagerRef.current = new ServerEventsManager((url, hasUnread) => {
        setServerUnread(url, hasUnread);
      });
    }
    eventsManagerRef.current.sync(servers, activeServerUrl);

    return () => {
      // Don't destroy on every re-render — only on full unmount
    };
  }, [servers, activeServerUrl, setServerUnread]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      eventsManagerRef.current?.destroy();
    };
  }, []);

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  if (!activeServer || servers.length === 0) {
    return <AddServerModal onClose={() => {}} isInitial />;
  }

  return (
    <div style={styles.shell}>
      {!isMobile && <ServerList onAddServer={() => setShowAddModal(true)} />}
      <div style={styles.activeServerPane}>
        <ActiveServerShell
          key={activeServer.url}
          server={activeServer}
          onAddServer={() => setShowAddModal(true)}
        />
      </div>
      {showAddModal && <AddServerModal onClose={() => setShowAddModal(false)} />}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  loading: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    height: "100%",
    color: "var(--text-muted)",
    background: "var(--surface-0)",
  },
  shell: {
    display: "flex",
    height: "100%",
  },
  activeServerPane: {
    flex: 1,
    minWidth: 0,
    display: "flex",
  },
};
