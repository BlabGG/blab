import { useState, useEffect, useCallback, useRef } from "react";
import type { RoomUnread } from "../types";
import { listReadPositions, markRoomRead, listMentionCounts } from "../api/client";
import { useGlobalEvents } from "../contexts/GlobalEventsContext";
import { logError } from "../utils/logger";

function msgNum(id: string): number {
  const n = parseInt(id.replace("msg_", ""), 10);
  return isNaN(n) ? 0 : n;
}

export function useUnreadTracking(currentRoomId: string | null | undefined, currentUserId?: string) {
  const [unreadMap, setUnreadMap] = useState<Map<string, RoomUnread>>(new Map());
  const [mentionCounts, setMentionCounts] = useState<Map<string, number>>(new Map());
  const currentRoomRef = useRef(currentRoomId);
  currentRoomRef.current = currentRoomId;
  const { addListener, reconnectCount } = useGlobalEvents();

  // Fetch on mount + re-fetch on reconnect
  useEffect(() => {
    let cancelled = false;

    const poll = async () => {
      try {
        const data = await listReadPositions();
        if (cancelled) return;
        const map = new Map<string, RoomUnread>();
        for (const item of data) {
          map.set(item.roomId, item);
        }
        setUnreadMap(map);
      } catch (e) {
        logError("Unread.listPositions", e);
      }

      try {
        const counts = await listMentionCounts();
        if (cancelled) return;
        setMentionCounts(new Map(Object.entries(counts)));
      } catch (e) {
        logError("Unread.listMentions", e);
      }
    };

    poll();
    return () => {
      cancelled = true;
    };
  }, [reconnectCount]);

  // Listen for new_message events to update unread state instantly
  useEffect(() => {
    return addListener("new_message", (payload) => {
      const { roomId, msgId, mentions } = payload;
      if (roomId === currentRoomRef.current) return;
      setUnreadMap((prev) => {
        const next = new Map(prev);
        const existing = next.get(roomId);
        next.set(roomId, {
          roomId,
          lastReadMsgId: existing?.lastReadMsgId ?? "",
          latestMsgId: msgId,
        });
        return next;
      });
      // Increment mention count if the current user was mentioned
      if (currentUserId && mentions?.includes(currentUserId)) {
        setMentionCounts((prev) => {
          const next = new Map(prev);
          next.set(roomId, (next.get(roomId) ?? 0) + 1);
          return next;
        });
      }
    });
  }, [addListener, currentUserId]);

  const hasUnread = useCallback(
    (roomId: string): boolean => {
      const entry = unreadMap.get(roomId);
      if (!entry || !entry.latestMsgId) return false;
      if (!entry.lastReadMsgId) return true; // never read
      return msgNum(entry.latestMsgId) > msgNum(entry.lastReadMsgId);
    },
    [unreadMap],
  );

  const getLastReadMsgId = useCallback(
    (roomId: string): string | null => {
      const entry = unreadMap.get(roomId);
      return entry?.lastReadMsgId || null;
    },
    [unreadMap],
  );

  const markRead = useCallback(
    (roomId: string, msgId: string) => {
      // Optimistic update
      setUnreadMap((prev) => {
        const next = new Map(prev);
        const existing = next.get(roomId);
        if (existing && msgNum(existing.lastReadMsgId) >= msgNum(msgId)) {
          return prev; // already up to date
        }
        next.set(roomId, {
          roomId,
          lastReadMsgId: msgId,
          latestMsgId: existing?.latestMsgId ?? msgId,
        });
        return next;
      });
      // Clear mention count for the room
      setMentionCounts((prev) => {
        if (!prev.has(roomId)) return prev;
        const next = new Map(prev);
        next.delete(roomId);
        return next;
      });
      markRoomRead(roomId, msgId).catch((e) => logError("Unread.markRead", e));
    },
    [],
  );

  const getMentionCount = useCallback(
    (roomId: string): number => mentionCounts.get(roomId) ?? 0,
    [mentionCounts],
  );

  return { hasUnread, getLastReadMsgId, markRead, getMentionCount };
}
