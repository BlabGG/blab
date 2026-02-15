import { createContext, useContext, useState, useCallback, useEffect, useRef } from "react";
import type { ReactNode } from "react";
import type { SavedServer } from "../types";
import { ServerApiClient } from "../api/serverClient";

const STORAGE_KEY = "banter_servers";
const ACTIVE_KEY = "banter_active_server";

interface MultiServerContextValue {
  servers: SavedServer[];
  activeServerUrl: string | null;
  addServer: (server: SavedServer) => void;
  removeServer: (url: string) => void;
  switchServer: (url: string) => void;
  updateServer: (url: string, updates: Partial<SavedServer>) => void;
  serverUnreads: Record<string, boolean>;
  setServerUnread: (url: string, hasUnread: boolean) => void;
}

const MultiServerContext = createContext<MultiServerContextValue | null>(null);

export function useMultiServer() {
  const ctx = useContext(MultiServerContext);
  if (!ctx) throw new Error("useMultiServer must be used within MultiServerProvider");
  return ctx;
}

function loadServers(): SavedServer[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return [];
}

function saveServers(servers: SavedServer[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(servers));
}

function loadActiveUrl(): string | null {
  return localStorage.getItem(ACTIVE_KEY);
}

function saveActiveUrl(url: string | null) {
  if (url) {
    localStorage.setItem(ACTIVE_KEY, url);
  } else {
    localStorage.removeItem(ACTIVE_KEY);
  }
}

export function MultiServerProvider({ children }: { children: ReactNode }) {
  const [servers, setServers] = useState<SavedServer[]>(loadServers);
  const [activeServerUrl, setActiveServerUrl] = useState<string | null>(() => {
    const saved = loadActiveUrl();
    const serverList = loadServers();
    if (saved && serverList.some((s) => s.url === saved)) return saved;
    return serverList.length > 0 ? serverList[0].url : null;
  });
  const [serverUnreads, setServerUnreads] = useState<Record<string, boolean>>({});
  const validatedRef = useRef(false);

  // Persist servers on change
  useEffect(() => {
    saveServers(servers);
  }, [servers]);

  // Persist active URL on change
  useEffect(() => {
    saveActiveUrl(activeServerUrl);
  }, [activeServerUrl]);

  // Validate tokens on mount
  useEffect(() => {
    if (validatedRef.current) return;
    validatedRef.current = true;

    servers.forEach((server) => {
      const client = new ServerApiClient(server.url, server.token);
      client.request<{ id: string; username: string; avatarUrl?: string }>("/auth/me").catch(() => {
        // Token is invalid — mark for re-auth by clearing token
        setServers((prev) =>
          prev.map((s) =>
            s.url === server.url ? { ...s, token: "" } : s
          )
        );
      });
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const addServer = useCallback((server: SavedServer) => {
    setServers((prev) => {
      const existing = prev.find((s) => s.url === server.url);
      if (existing) {
        return prev.map((s) => (s.url === server.url ? { ...s, ...server } : s));
      }
      return [...prev, { ...server, order: prev.length }];
    });
    setActiveServerUrl(server.url);
  }, []);

  const removeServer = useCallback((url: string) => {
    setServers((prev) => prev.filter((s) => s.url !== url));
    setActiveServerUrl((current) => {
      if (current === url) {
        const remaining = loadServers().filter((s) => s.url !== url);
        return remaining.length > 0 ? remaining[0].url : null;
      }
      return current;
    });
  }, []);

  const switchServer = useCallback((url: string) => {
    setActiveServerUrl(url);
    setServerUnreads((prev) => ({ ...prev, [url]: false }));
  }, []);

  const updateServer = useCallback((url: string, updates: Partial<SavedServer>) => {
    setServers((prev) =>
      prev.map((s) => (s.url === url ? { ...s, ...updates } : s))
    );
  }, []);

  const setServerUnread = useCallback((url: string, hasUnread: boolean) => {
    setServerUnreads((prev) => {
      if (prev[url] === hasUnread) return prev;
      return { ...prev, [url]: hasUnread };
    });
  }, []);

  return (
    <MultiServerContext.Provider
      value={{
        servers,
        activeServerUrl,
        addServer,
        removeServer,
        switchServer,
        updateServer,
        serverUnreads,
        setServerUnread,
      }}
    >
      {children}
    </MultiServerContext.Provider>
  );
}
