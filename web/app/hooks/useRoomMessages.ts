import { useState, useEffect, useCallback, useRef } from "react";
import type { Message } from "../types";
import type { ScopedApi } from "../services/api/client";
import { RoomWebSocket } from "../services/websocket/RoomWebSocket";
import { haptic } from "../utils/haptic";
import { logError } from "../utils/logger";

/** Number of messages fetched per page — must match the server's page size. */
const MESSAGES_PAGE_SIZE = 50;

function messageSeq(id: string | null | undefined): number | null {
  if (!id) return null;
  const seq = Number(id.replace(/^msg_/, ""));
  return Number.isFinite(seq) ? seq : null;
}

function shouldAdvanceReadPosition(currentMsgId: string | null | undefined, nextMsgId: string): boolean {
  if (currentMsgId === nextMsgId) return false;
  const currentSeq = messageSeq(currentMsgId);
  const nextSeq = messageSeq(nextMsgId);
  if (currentSeq !== null && nextSeq !== null) return nextSeq > currentSeq;
  return true;
}

interface Options {
  roomId: string;
  api: ScopedApi;
  lastReadMsgId: string | null;
  onMarkRead: (roomId: string, msgId: string) => void;
}

export function useRoomMessages({ roomId, api, lastReadMsgId, onMarkRead }: Options) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [oldestId, setOldestId] = useState<string | undefined>(undefined);
  const [hasMore, setHasMore] = useState(true);
  const shouldScroll = useRef(true);
  const lastReadRef = useRef(lastReadMsgId);
  const persistedReadRef = useRef(lastReadMsgId);

  useEffect(() => {
    lastReadRef.current = lastReadMsgId;
    persistedReadRef.current = lastReadMsgId;
  }, [lastReadMsgId]);

  const markReadIfNeeded = useCallback((msgId: string) => {
    if (!shouldAdvanceReadPosition(lastReadRef.current, msgId)) return;
    const previousRead = lastReadRef.current;
    lastReadRef.current = msgId;
    api.markRoomRead(roomId, msgId)
      .then(() => {
        persistedReadRef.current = msgId;
        onMarkRead(roomId, msgId);
      })
      .catch(() => {
        if (lastReadRef.current === msgId) {
          lastReadRef.current = persistedReadRef.current ?? previousRead;
        }
      });
  }, [api, onMarkRead, roomId]);

  useEffect(() => {
    const controller = new AbortController();
    setInitialLoading(true);
    setMessages([]);
    setOldestId(undefined);
    setHasMore(true);
    shouldScroll.current = true;

    (async () => {
      try {
        const data = await api.listMessages(roomId, undefined, { signal: controller.signal });
        const reversed = data.slice().reverse();
        setMessages(reversed);
        if (data.length > 0) {
          setOldestId(data[data.length - 1].id);
          markReadIfNeeded(data[0].id);
        }
        setHasMore(data.length === MESSAGES_PAGE_SIZE);
      } catch (e) {
        if (!controller.signal.aborted) logError("Messages.load", e);
      } finally {
        if (!controller.signal.aborted) setInitialLoading(false);
      }
    })();
    return () => controller.abort();
  }, [roomId, api, markReadIfNeeded]);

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
          markReadIfNeeded(msg.id);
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
  }, [roomId, api, markReadIfNeeded]);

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

  const send = useCallback(async (content: string, attachments: File[] = []) => {
    const trimmed = content.trim();
    if ((!trimmed && attachments.length === 0) || sending) return false;
    setSending(true);
    try {
      await api.sendMessage(roomId, trimmed, attachments);
      shouldScroll.current = true;
      haptic("light");
      return true;
    } catch (e) {
      logError("Messages.send", e);
      return false;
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
    initialLoading,
    hasMore,
    sending,
    shouldScroll,
    lastReadRef,
    loadOlder,
    send,
    handleToggleReaction,
  };
}
