import { useEffect, useCallback } from "react";
import type { Room, User, Conversation } from "../types";

interface Options {
  currentRoom: Room | null;
  conversations: Conversation[];
  userId: string;
}

export function useTabTitle({ currentRoom, conversations, userId }: Options) {
  const getDMRecipient = useCallback(
    (room: Room): User | undefined => {
      if (room.type !== "dm") return undefined;
      const conv = conversations.find((c) => c.room.id === room.id);
      return conv?.members.find((m) => m.id !== userId) ?? conv?.members[0];
    },
    [conversations, userId],
  );

  useEffect(() => {
    if (currentRoom) {
      if (currentRoom.type === "dm") {
        const conv = conversations.find((c) => c.room.id === currentRoom.id);
        if (conv && conv.members.length > 2) {
          const names = conv.members
            .filter((m) => m.id !== userId)
            .map((m) => m.username)
            .join(", ");
          document.title = `${names} - Blab`;
        } else {
          const recipient = getDMRecipient(currentRoom);
          document.title = recipient ? `${recipient.username} - Blab` : "DM - Blab";
        }
      } else {
        document.title = `#${currentRoom.name} - Blab`;
      }
    } else {
      document.title = "Blab";
    }
  }, [currentRoom, getDMRecipient, conversations, userId]);

  return getDMRecipient;
}
