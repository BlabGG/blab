import { useState, useEffect, useCallback, useRef } from "react";
import type { Message } from "../types";
import type { ScopedApi } from "../services/api/client";
import { RoomWebSocket } from "../services/websocket/RoomWebSocket";
import { haptic } from "../utils/haptic";
import { logError } from "../utils/logger";

/** Number of messages fetched per page — must match the server's page size. */
const MESSAGES_PAGE_SIZE = 50;

interface Options {
  roomId: string;
  api: ScopedApi;
  lastReadMsgId: string | null;
  onMarkRead: (roomId: string, msgId: string) => void;
}

export function useRoomMessages({ roomId, api, lastReadMsgId, onMarkRead }: Options) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [sending, setSending] = useState(false);
  const [oldestId, setOldestId] = useState<string | undefined>(undefined);
  const [hasMore, setHasMore] = useState(true);
  const shouldScroll = useRef(true);
  const lastReadRef = useRef(lastReadMsgId);

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const data = await api.listMessages(roomId, undefined, { signal: controller.signal });
        const reversed = data.slice().reverse();
        setMessages(reversed);
        if (data.length > 0) {
          setOldestId(data[data.length - 1].id);
          onMarkRead(roomId, data[0].id);
          api.markRoomRead(roomId, data[0].id).catch(() => {});
        }
        setHasMore(data.length === MESSAGES_PAGE_SIZE);
      } catch (e) {
        if (!controller.signal.aborted) logError("Messages.load", e);
      }
    })();
    return () => controller.abort();
  }, [roomId, api, onMarkRead]);

  // Room WebSocket
  useEffect(() => {
    const ws = new RoomWebSocket(
      () => api.connectRoomWS(roomId),
      {
        onNewMessage: (msg) => {
          setMessages((prev) => {
            if (prev.some((m) => m.id === msg.id)) return prev;
            return [...prev, msg];
          });
          shouldScroll.current = true;
          lastReadRef.current = msg.id;
          onMarkRead(roomId, msg.id);
          api.markRoomRead(roomId, msg.id).catch(() => {});
        },
        onReactionUpdate: (messageId, reactions) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === messageId ? { ...m, reactions: reactions ?? undefined } : m
            )
          );
        },
        onMessageDeleted: (messageId) => {
          setMessages((prev) => prev.filter((m) => m.id !== messageId));
        },
      },
    );
    return () => ws.destroy();
  }, [roomId, api, onMarkRead]);

  const loadOlder = useCallback(async () => {
    if (!oldestId) return;
    try {
      const data = await api.listMessages(roomId, oldestId);
      const older = data.slice().reverse();
      if (older.length > 0) {
        setOldestId(data[data.length - 1].id);
        setMessages((prev) => [...older, ...prev]);
        shouldScroll.current = false;
      }
      setHasMore(data.length === MESSAGES_PAGE_SIZE);
    } catch (e) {
      logError("Messages.loadOlder", e);
    }
  }, [roomId, oldestId, api]);

  const send = useCallback(async (content: string) => {
    if (!content.trim() || sending) return;
    setSending(true);
    try {
      await api.sendMessage(roomId, content.trim());
      shouldScroll.current = true;
      haptic("light");
    } catch (e) {
      logError("Messages.send", e);
    } finally {
      setSending(false);
    }
  }, [roomId, sending, api]);

  const handleToggleReaction = useCallback(async (messageId: string, emoji: string) => {
    try {
      const { reactions } = await api.toggleReaction(roomId, messageId, emoji);
      haptic("light");
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId ? { ...m, reactions: reactions ?? undefined } : m
        )
      );
    } catch (e) {
      logError("Messages.toggleReaction", e);
    }
  }, [roomId, api]);

  return {
    messages,
    setMessages,
    hasMore,
    sending,
    shouldScroll,
    lastReadRef,
    loadOlder,
    send,
    handleToggleReaction,
  };
}
