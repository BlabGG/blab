import { useState, useRef, useEffect } from "react";
import type { Room, User, Conversation } from "../types";
import type { ScopedApi } from "../services/api/client";
import type { GlobalEventsService } from "../services/websocket/GlobalEventsService";
import usePushNotifications from "./usePushNotifications";
import { logError } from "../utils/logger";

interface Options {
  userId: string;
  currentRoomRef: React.RefObject<Room | null>;
  conversations: Conversation[];
  api: ScopedApi | null;
  eventsService: GlobalEventsService | null;
}

export function useDesktopNotifications({ userId, currentRoomRef, conversations, api, eventsService }: Options) {
  const [notifPermission, setNotifPermission] = useState(() =>
    "Notification" in window ? Notification.permission : "denied"
  );
  const showNotifBanner = notifPermission === "default" && "Notification" in window;
  const conversationsRef = useRef(conversations);
  conversationsRef.current = conversations;
  const apiRef = useRef(api);
  apiRef.current = api;

  usePushNotifications(notifPermission, api);

  const handleEnableNotifications = async () => {
    const result = await Notification.requestPermission();
    setNotifPermission(result);
  };

  const dismissNotifBanner = () => setNotifPermission("denied");

  useEffect(() => {
    if (!eventsService) return;

    return eventsService.addListener("new_message", (payload) => {
      const { roomId, userId: msgUserId, preview, mentions } = payload;
      if (currentRoomRef.current?.id === roomId) return;
      if (msgUserId === userId) return;
      if (!("Notification" in window) || Notification.permission !== "granted") return;

      const notify = (title: string, body: string, tag: string, url: string) => {
        try { new Notification(title, { body, tag }); } catch (e) { logError("Notifications.show", e); }
        if ("serviceWorker" in navigator) {
          navigator.serviceWorker.ready.then((reg) =>
            reg.showNotification(title, { body, tag, data: { url } })
          ).catch((e) => logError("Notifications.sw", e));
        }
      };

      const convs = conversationsRef.current;
      const dmConv = convs.find((c) => c.room.id === roomId);
      if (dmConv) {
        const others = dmConv.members.filter((m: User) => m.id !== userId);
        const senderLabel = others.map((m: User) => m.username).join(", ") || "someone";
        notify(
          `Message from ${senderLabel}`,
          preview || "You received a direct message",
          `dm-${roomId}`,
          `/dm/${roomId}`,
        );
        return;
      }

      if (!mentions?.includes(userId)) return;
      const currentApi = apiRef.current;
      if (!currentApi) return;
      currentApi.listRooms().then((rooms) => {
        const room = rooms.find((r) => r.id === roomId);
        const channelName = room ? `#${room.name}` : "a channel";
        notify(
          `Mentioned in ${channelName}`,
          preview || "You were mentioned in a message",
          `mention-${roomId}`,
          `/channels/${encodeURIComponent(room?.name ?? roomId)}`,
        );
      });
    });
  }, [eventsService, userId, currentRoomRef]);

  return {
    showNotifBanner,
    handleEnableNotifications,
    dismissNotifBanner,
  };
}
