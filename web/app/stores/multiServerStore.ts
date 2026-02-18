import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { SavedServer } from "../types";
import { ServerApiClient } from "../services/api/client";
import { logError } from "../utils/logger";

interface MultiServerState {
  servers: SavedServer[];
  activeServerUrl: string | null;
  serverUnreads: Record<string, boolean>;
}

interface MultiServerActions {
  addServer: (server: SavedServer) => void;
  removeServer: (url: string) => void;
  switchServer: (url: string) => void;
  updateServer: (url: string, updates: Partial<SavedServer>) => void;
  setServerUnread: (url: string, hasUnread: boolean) => void;
  validateTokens: () => void;
}

export type MultiServerStore = MultiServerState & MultiServerActions;

export const useMultiServerStore = create<MultiServerStore>()(
  persist(
    (set, get) => ({
      servers: [],
      activeServerUrl: null,
      serverUnreads: {},

      addServer: (server) => {
        set((state) => {
          const existing = state.servers.find((s) => s.url === server.url);
          const servers = existing
            ? state.servers.map((s) => (s.url === server.url ? { ...s, ...server } : s))
            : [...state.servers, { ...server, order: state.servers.length }];
          return { servers, activeServerUrl: server.url };
        });
      },

      removeServer: (url) => {
        set((state) => {
          const servers = state.servers.filter((s) => s.url !== url);
          const activeServerUrl =
            state.activeServerUrl === url
              ? servers.length > 0
                ? servers[0].url
                : null
              : state.activeServerUrl;
          return { servers, activeServerUrl };
        });
      },

      switchServer: (url) => {
        set((state) => ({
          activeServerUrl: url,
          serverUnreads: { ...state.serverUnreads, [url]: false },
        }));
      },

      updateServer: (url, updates) => {
        set((state) => ({
          servers: state.servers.map((s) =>
            s.url === url ? { ...s, ...updates } : s
          ),
        }));
      },

      setServerUnread: (url, hasUnread) => {
        set((state) => {
          if (state.serverUnreads[url] === hasUnread) return state;
          return { serverUnreads: { ...state.serverUnreads, [url]: hasUnread } };
        });
      },

      validateTokens: () => {
        const { servers } = get();
        servers.forEach((server) => {
          if (!server.token) return;
          const client = new ServerApiClient(server.url, server.token);
          client
            .request<{ id: string; username: string; avatarUrl?: string }>("/auth/me")
            .catch((e) => {
              logError("MultiServer.validateToken", e);
              set((state) => ({
                servers: state.servers.map((s) =>
                  s.url === server.url ? { ...s, token: "" } : s
                ),
              }));
            });
        });
      },
    }),
    {
      name: "banter_servers",
      partialize: (state) => ({
        servers: state.servers,
        activeServerUrl: state.activeServerUrl,
      }),
    },
  ),
);
