import { useState, useEffect, useCallback, useRef } from "react";
import type { Room } from "../types";
import { listRooms, getRoom } from "../api/client";
import { useVoice } from "../components/VoiceContext";
import { logError } from "../utils/logger";

type SettingsView = "serverSettings" | "rolesSettings" | null;

export function useNavigation() {
  const [currentRoom, setCurrentRoom] = useState<Room | null>(null);
  const [settingsRoom, _setSettingsRoom] = useState<Room | null>(null);
  const [settingsView, _setSettingsView] = useState<SettingsView>(null);

  const setSettingsRoom = useCallback((room: Room | null) => {
    _setSettingsRoom(room);
    if (room) _setSettingsView(null);
  }, []);

  const setSettingsView = useCallback((view: SettingsView) => {
    _setSettingsView(view);
    if (view) _setSettingsRoom(null);
  }, []);
  const { voiceRoom, joinVoice, leaveVoice } = useVoice();
  const currentRoomRef = useRef(currentRoom);
  currentRoomRef.current = currentRoom;

  // Sync room selection with URL on mount
  useEffect(() => {
    const dmMatch = window.location.pathname.match(/^\/dm\/(.+)$/);
    if (dmMatch) {
      const roomId = decodeURIComponent(dmMatch[1]);
      getRoom(roomId)
        .then((room) => setCurrentRoom(room))
        .catch((e) => logError("Navigation.getRoom", e));
      return;
    }

    listRooms()
      .then((rooms) => {
        const match = window.location.pathname.match(/^\/channels\/(.+)$/);
        const name = match ? decodeURIComponent(match[1]) : null;
        const target = name ? rooms.find((r) => r.name === name) : null;
        if (target) {
          setCurrentRoom(target);
        } else {
          const firstText = rooms.find((r) => r.type === "text");
          if (firstText) {
            setCurrentRoom(firstText);
            history.replaceState(null, "", "/channels/" + encodeURIComponent(firstText.name));
          }
        }
      })
      .catch((e) => logError("Navigation.listRooms", e));
  }, []);

  // Handle browser back/forward navigation
  useEffect(() => {
    const handlePopState = () => {
      const dmMatch = window.location.pathname.match(/^\/dm\/(.+)$/);
      if (dmMatch) {
        const roomId = decodeURIComponent(dmMatch[1]);
        getRoom(roomId)
          .then((room) => setCurrentRoom(room))
          .catch((e) => logError("Navigation.getRoom", e));
        return;
      }

      const match = window.location.pathname.match(/^\/channels\/(.+)$/);
      const name = match ? decodeURIComponent(match[1]) : null;
      if (name) {
        listRooms().then((rooms) => {
          const target = rooms.find((r) => r.name === name);
          if (target) setCurrentRoom(target);
        });
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  // Handle navigate messages from service worker notification clicks
  useEffect(() => {
    let navigating = false;

    async function consumePendingNav() {
      if (navigating) return;
      try {
        const cache = await caches.open("sw-pending-nav");
        const resp = await cache.match("/_pending-nav");
        if (!resp) return;
        await cache.delete("/_pending-nav");
        const { url, ts } = await resp.json();
        if (ts && Date.now() - ts > 2 * 60 * 1000) return;
        if (url && window.location.pathname !== url) {
          navigating = true;
          history.pushState(null, "", url);
          window.dispatchEvent(new PopStateEvent("popstate"));
          navigating = false;
        }
      } catch (e) {
        logError("Navigation.pendingNav", e);
      }
    }

    const onVisChange = () => {
      if (document.visibilityState === "visible") consumePendingNav();
    };
    document.addEventListener("visibilitychange", onVisChange);

    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === "navigate" && event.data.url) {
        caches.open("sw-pending-nav").then((c) => c.delete("/_pending-nav")).catch((e) => logError("Navigation.clearCache", e));
        if (window.location.pathname !== event.data.url) {
          history.pushState(null, "", event.data.url);
          window.dispatchEvent(new PopStateEvent("popstate"));
        }
      }
    };
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", onMessage);
    }

    consumePendingNav();

    return () => {
      document.removeEventListener("visibilitychange", onVisChange);
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.removeEventListener("message", onMessage);
      }
    };
  }, []);

  const navigateToRoom = useCallback(
    (room: Room) => {
      setSettingsRoom(null);
      _setSettingsView(null);
      if (room.type === "voice") {
        if (voiceRoom?.id !== room.id) {
          joinVoice(room);
        }
      }
      setCurrentRoom(room);
      if (room.type === "dm") {
        history.pushState(null, "", "/dm/" + room.id);
      } else {
        history.pushState(null, "", "/channels/" + encodeURIComponent(room.name));
      }
    },
    [voiceRoom, joinVoice],
  );

  const navigateToDM = useCallback(
    (room: Room) => {
      setCurrentRoom(room);
      history.pushState(null, "", "/dm/" + room.id);
    },
    [],
  );

  const handleLeaveVoice = useCallback(() => {
    leaveVoice();
    if (currentRoomRef.current?.type === "voice") {
      listRooms()
        .then((rooms) => {
          const firstText = rooms.find((r) => r.type === "text");
          setCurrentRoom(firstText ?? null);
          if (firstText) {
            history.replaceState(null, "", "/channels/" + encodeURIComponent(firstText.name));
          }
        })
        .catch((e) => { logError("Navigation.leaveVoice", e); setCurrentRoom(null); });
    }
  }, [leaveVoice]);

  return {
    currentRoom,
    setCurrentRoom,
    settingsRoom,
    setSettingsRoom,
    settingsView,
    setSettingsView,
    currentRoomRef,
    navigateToRoom,
    navigateToDM,
    handleLeaveVoice,
  };
}
