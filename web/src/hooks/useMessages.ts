import { useState, useEffect, useCallback, useRef } from "react";
import type { Message, ReactionUpdateEvent } from "../types";
import { listMessages, sendMessage, connectRoomWS, toggleReaction } from "../api/client";
import { useReconnectingWebSocket } from "./useReconnectingWebSocket";
import { haptic } from "../utils/haptic";
import { logError } from "../utils/logger";

type RoomWSEvent =
  | { type: "new_message"; payload: Message }
  | { type: "reaction_update"; payload: ReactionUpdateEvent }
  | { type: "message_deleted"; payload: { roomId: string; messageId: string } };

interface Options {
  roomId: string;
  lastReadMsgId: string | null;
  onMarkRead: (roomId: string, msgId: string) => void;
}

export function useMessages({ roomId, lastReadMsgId, onMarkRead }: Options) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [sending, setSending] = useState(false);
  const [oldestId, setOldestId] = useState<string | undefined>(undefined);
  const [hasMore, setHasMore] = useState(true);
  const shouldScroll = useRef(true);
  const lastReadRef = useRef(lastReadMsgId);

  const loadMessages = useCallback(async () => {
    try {
      const data = await listMessages(roomId);
      const reversed = data.slice().reverse();
      setMessages(reversed);
      if (data.length > 0) {
        setOldestId(data[data.length - 1].id);
        onMarkRead(roomId, data[0].id);
      }
      setHasMore(data.length === 50);
    } catch (e) {
      logError("Messages.load", e);
    }
  }, [roomId, onMarkRead]);

  useEffect(() => {
    loadMessages();
  }, [loadMessages]);

  useReconnectingWebSocket({
    createSocket: () => connectRoomWS(roomId),
    onMessage: (ev) => {
      const event: RoomWSEvent = JSON.parse(ev.data);
      if (event.type === "new_message") {
        const msg = event.payload;
        setMessages((prev) => {
          if (prev.some((m) => m.id === msg.id)) return prev;
          return [...prev, msg];
        });
        shouldScroll.current = true;
        lastReadRef.current = msg.id;
        onMarkRead(roomId, msg.id);
      } else if (event.type === "reaction_update") {
        const { messageId, reactions } = event.payload;
        setMessages((prev) =>
          prev.map((m) => m.id === messageId ? { ...m, reactions: reactions ?? undefined } : m)
        );
      } else if (event.type === "message_deleted") {
        const { messageId } = event.payload;
        setMessages((prev) => prev.filter((m) => m.id !== messageId));
      }
    },
  }, [roomId, onMarkRead]);

  const loadOlder = useCallback(async () => {
    if (!oldestId) return;
    try {
      const data = await listMessages(roomId, oldestId);
      const older = data.slice().reverse();
      if (older.length > 0) {
        setOldestId(data[data.length - 1].id);
        setMessages((prev) => [...older, ...prev]);
        shouldScroll.current = false;
      }
      setHasMore(data.length === 50);
    } catch (e) {
      logError("Messages.loadOlder", e);
    }
  }, [roomId, oldestId]);

  const send = useCallback(async (content: string) => {
    if (!content.trim() || sending) return;
    setSending(true);
    try {
      await sendMessage(roomId, content.trim());
      shouldScroll.current = true;
      haptic("light");
    } catch (e) {
      logError("Messages.send", e);
    } finally {
      setSending(false);
    }
  }, [roomId, sending]);

  const handleToggleReaction = useCallback(async (messageId: string, emoji: string) => {
    try {
      const { reactions } = await toggleReaction(roomId, messageId, emoji);
      haptic("light");
      setMessages((prev) =>
        prev.map((m) => m.id === messageId ? { ...m, reactions: reactions ?? undefined } : m)
      );
    } catch (e) { logError("Messages.toggleReaction", e); }
  }, [roomId]);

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
