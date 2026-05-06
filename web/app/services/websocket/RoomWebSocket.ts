import type { Message, ReactionUpdateEvent } from "../../types";
import { ReconnectingWebSocket } from "./ReconnectingWebSocket";

type RoomWSEvent =
  | { type: "new_message"; payload: Message }
  | { type: "reaction_update"; payload: ReactionUpdateEvent }
  | { type: "message_deleted"; payload: { roomId: string; messageId: string } };

export interface RoomWebSocketHandlers {
  onNewMessage: (msg: Message) => void;
  onReactionUpdate: (messageId: string, reactions: ReactionUpdateEvent["reactions"]) => void;
  onMessageDeleted: (messageId: string) => void;
}

export class RoomWebSocket {
  private rws: ReconnectingWebSocket;

  constructor(
    createSocket: () => WebSocket,
    handlers: RoomWebSocketHandlers,
  ) {
    this.rws = new ReconnectingWebSocket({
      name: "room",
      createSocket,
      onMessage: (e) => {
        try {
          const event: RoomWSEvent = JSON.parse(e.data);
          if (event.type === "new_message") {
            handlers.onNewMessage(event.payload);
          } else if (event.type === "reaction_update") {
            handlers.onReactionUpdate(event.payload.messageId, event.payload.reactions);
          } else if (event.type === "message_deleted") {
            handlers.onMessageDeleted(event.payload.messageId);
          }
        } catch {
          // ignore malformed
        }
      },
    });
  }

  destroy() {
    this.rws.destroy();
  }
}
