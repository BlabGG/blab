import { useEffect } from "react";
import type { Conversation } from "../types";

export function useAppBadge(
  conversations: Conversation[],
  hasUnread: (roomId: string) => boolean,
) {
  useEffect(() => {
    let total = 0;
    for (const conv of conversations) {
      if (hasUnread(conv.room.id)) total++;
    }
    if ("setAppBadge" in navigator) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      if (total > 0) (navigator as any).setAppBadge(total);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      else (navigator as any).clearAppBadge();
    }
  }, [conversations, hasUnread]);
}
