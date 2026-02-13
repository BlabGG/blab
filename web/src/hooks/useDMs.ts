import { useState, useEffect } from "react";
import type { Conversation } from "../types";
import { listConversations } from "../api/client";
import { useGlobalEvents } from "../contexts/GlobalEventsContext";

export function useDMs(currentUserId: string) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const { addListener, reconnectCount } = useGlobalEvents();

  useEffect(() => {
    listConversations()
      .then(setConversations)
      .catch(() => {});
  }, [reconnectCount]);

  useEffect(() => {
    return addListener("conversation_created", (payload) => {
      const data = payload as { room: Conversation["room"]; members: Conversation["members"] };
      // Only add if current user is a member
      if (!data.members.some((m) => m.id === currentUserId)) return;
      setConversations((prev) => {
        if (prev.some((c) => c.room.id === data.room.id)) return prev;
        return [{ room: data.room, members: data.members }, ...prev];
      });
    });
  }, [addListener, currentUserId]);

  useEffect(() => {
    return addListener("conversation_members_added", (payload) => {
      const data = payload as { room: Conversation["room"]; members: Conversation["members"] };
      if (!data.members.some((m) => m.id === currentUserId)) return;
      setConversations((prev) => {
        const idx = prev.findIndex((c) => c.room.id === data.room.id);
        if (idx >= 0) {
          const updated = [...prev];
          updated[idx] = { room: data.room, members: data.members };
          return updated;
        }
        // New to this user (they were just added)
        return [{ room: data.room, members: data.members }, ...prev];
      });
    });
  }, [addListener, currentUserId]);

  return { conversations, setConversations };
}
