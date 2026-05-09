import { useState, useRef, useEffect } from "react";
import type { Room, User, Conversation } from "../types";
import type { ScopedApi } from "../services/api/client";
import type { GlobalEventsService } from "../services/websocket/GlobalEventsService";
import usePushNotifications from "./usePushNotifications";
import { logError } from "../utils/logger";

const serviceWorkerNotificationTimeoutMs = 750;
const electronNotificationAckTimeoutMs = 1000;

type BlabNotificationOptions = NotificationOptions & {
  renotify?: boolean;
};

function notificationOptions(body: string, tag: string, url: string): BlabNotificationOptions {
  return {
    body,
    tag,
    data: { url },
    renotify: true,
    silent: false,
  };
}

function electronNotificationBridge() {
  return window.electronAPI?.showNotification;
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, onTimeout: () => T): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((resolve) => setTimeout(() => resolve(onTimeout()), timeoutMs)),
  ]);
}

interface Options {
  userId: string;
  currentRoomRef: React.RefObject<Room | null>;
  rooms: Room[];
  conversations: Conversation[];
  api: ScopedApi | null;
  eventsService: GlobalEventsService | null;
}

export function useDesktopNotifications({ userId, currentRoomRef, rooms, conversations, api, eventsService }: Options) {
  const [notifPermission, setNotifPermission] = useState(() =>
    "Notification" in window ? Notification.permission : "denied"
  );
  const showNotifBanner = !electronNotificationBridge() && notifPermission === "default" && "Notification" in window;
  const roomsRef = useRef(rooms);
  roomsRef.current = rooms;
  const conversationsRef = useRef(conversations);
  conversationsRef.current = conversations;

  usePushNotifications(notifPermission, api);

  const handleEnableNotifications = async () => {
    const result = await Notification.requestPermission();
    setNotifPermission(result);
  };

  const dismissNotifBanner = () => setNotifPermission("denied");

  useEffect(() => {
    if (!eventsService) {
      return;
    }

    return eventsService.addListener("new_message", (payload) => {
      const { roomId, userId: msgUserId, preview, mentions } = payload;
      if (msgUserId === userId) {
        return;
      }
      const showElectronNotification = electronNotificationBridge();
      const canUseElectronNotification = !!showElectronNotification;
      if (!canUseElectronNotification && !("Notification" in window)) {
        return;
      }
      if (!canUseElectronNotification && Notification.permission !== "granted") {
        return;
      }
      const currentRoom = currentRoomRef.current;
      const isCurrentRoom = currentRoom?.id === roomId;
      const isMention = mentions?.includes(userId) ?? false;

      const notify = (title: string, body: string, tag: string, url: string) => {
        const foregroundTag = `${tag}-${Date.now()}`;
        const options = notificationOptions(body, foregroundTag, url);
        const showPageNotification = () => {
          if (!("Notification" in window)) {
            return;
          }
          try {
            new Notification(title, options);
          } catch (e) {
            logError("Notifications.show", e);
          }
        };

        if (showElectronNotification) {
          withTimeout(
            showElectronNotification(title, body, { tag: foregroundTag, url }),
            electronNotificationAckTimeoutMs,
            () => ({ ok: false, reason: "electron-ack-timeout" }),
          )
            .then((result) => {
              if (!result.ok) showPageNotification();
            })
            .catch((e) => {
              logError("Notifications.electron", e);
              showPageNotification();
            });
          return;
        }

        if (!("serviceWorker" in navigator)) {
          showPageNotification();
          return;
        }

        Promise.race([
          navigator.serviceWorker.ready,
          new Promise<null>((resolve) => setTimeout(() => resolve(null), serviceWorkerNotificationTimeoutMs)),
        ])
          .then((reg) => {
            if (!reg) {
              showPageNotification();
              return;
            }
            return reg.showNotification(title, options);
          })
          .catch((e) => {
            logError("Notifications.sw", e);
            showPageNotification();
          });
      };

      const convs = conversationsRef.current;
      const dmConv = convs.find((c) => c.room.id === roomId);
      if (dmConv) {
        if (isCurrentRoom) {
          return;
        }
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

      if (!isMention) {
        return;
      }
      const roomName = (isCurrentRoom ? currentRoom?.name : null)
        ?? roomsRef.current.find((room) => room.id === roomId)?.name
        ?? null;
      const title = roomName ? `Mentioned in #${roomName}` : "Mentioned in a channel";
      const url = roomName ? `/channels/${encodeURIComponent(roomName)}` : `/channels/${encodeURIComponent(roomId)}`;
      notify(
        title,
        preview || "You were mentioned in a message",
        `mention-${roomId}`,
        url,
      );
    });
  }, [eventsService, userId, currentRoomRef]);

  return {
    showNotifBanner,
    handleEnableNotifications,
    dismissNotifBanner,
  };
}
