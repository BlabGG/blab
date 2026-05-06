import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import type { Message, Room, User, Conversation } from "../../types";
import type { ScopedApi } from "../../services/api/client";
import { UsersIcon, UserPlusIcon, HashtagIcon } from "@heroicons/react/24/outline";
import { useServerStore } from "../../stores/serverStore";
import { useRoomMessages } from "../../hooks/useRoomMessages";
import AddMembersModal from "../shared/AddMembersModal";
import MentionAutocomplete from "./MentionAutocomplete";
import Avatar from "../shared/Avatar";
import UserPopover from "../shared/UserPopover";
import MessageItem, { preloadMessageContent } from "./MessageItem";
import DeleteMessageModal from "./DeleteMessageModal";
import RoomHeader from "../shared/RoomHeader";
import { logError } from "../../utils/logger";

preloadMessageContent();

interface Props {
  room: Room;
  api: ScopedApi;
  currentUserId: string;
  dmRecipient?: User;
  onSendMessage?: (user: User) => void;
  onChannelClick?: (roomId: string) => void;
  conversation?: Conversation;
  onMembersUpdated?: (conv: Conversation) => void;
}

export default function TextRoomView({ room, api, currentUserId, dmRecipient, onSendMessage, onChannelClick, conversation, onMembersUpdated }: Props) {
  const [showAddMembers, setShowAddMembers] = useState(false);
  const [input, setInput] = useState("");
  const users = useServerStore((s) => s.users);
  const [popover, setPopover] = useState<{ user: User; x: number; y: number } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{ message: Message; sender?: User } | null>(null);
  const messagesRef = useRef<HTMLDivElement>(null);
  const roles = useServerStore((s) => s.roles);
  const emojis = useServerStore((s) => s.emojis);
  const rooms = useServerStore((s) => s.rooms);
  const permissions = useServerStore((s) => s.permissions);
  const lastReadMsgId = useServerStore((s) => s.getLastReadMsgId(room.id));
  const markRead = useServerStore((s) => s.markRead);
  const usersById = useMemo(() => new Map(users.map((user) => [user.id, user])), [users]);
  const {
    messages, setMessages, initialLoading, hasMore, sending, shouldScroll, lastReadRef,
    loadOlder, send, handleToggleReaction,
  } = useRoomMessages({ roomId: room.id, api, lastReadMsgId, onMarkRead: markRead });
  const effectiveDmRecipient =
    dmRecipient ??
    (room.type === "dm" && conversation
      ? conversation.members.find((m) => m.id !== currentUserId) ?? conversation.members[0]
      : undefined);

  const handleDeleteMessage = useCallback(async (messageId: string) => {
    try {
      await api.deleteMessage(room.id, messageId);
      setMessages((prev) => prev.filter((m) => m.id !== messageId));
    } catch (e) {
      logError("TextRoom.deleteMessage", e);
    }
  }, [room.id, setMessages, api]);

  const handleRequestDelete = useCallback((messageId: string, event: React.MouseEvent) => {
    if (event.shiftKey) {
      handleDeleteMessage(messageId);
      return;
    }
    const message = messages.find((m) => m.id === messageId);
    if (!message) return;
    const sender = users.find((u) => u.id === message.userId);
    setPendingDelete({ message, sender });
  }, [messages, users, handleDeleteMessage]);

  const scrollToBottom = useCallback(() => {
    const el = messagesRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, []);

  useEffect(() => {
    if (shouldScroll.current) {
      scrollToBottom();
    }
  }, [messages, scrollToBottom, shouldScroll]);

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const onResize = () => {
      if (shouldScroll.current) scrollToBottom();
    };
    vv.addEventListener("resize", onResize);
    return () => vv.removeEventListener("resize", onResize);
  }, [scrollToBottom, shouldScroll]);

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    send(input).then(() => setInput(""));
  };

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    shouldScroll.current = el.scrollHeight - el.scrollTop - el.clientHeight < 50;
  };

  const handleUsernameClick = useCallback((e: React.MouseEvent, user: User) => {
    setPopover({ user, x: e.clientX, y: e.clientY });
  }, []);

  return (
    <div style={styles.container}>
      <RoomHeader showMembersToggle>
        {room.type === "dm" && conversation && conversation.members.length > 2 ? (
          <>
            <UsersIcon style={{ width: 24, height: 24, color: "var(--text-secondary)" }} />
            <h2 style={styles.title}>
              {conversation.members
                .filter((m) => m.id !== currentUserId)
                .map((m) => m.username)
                .join(", ")}
            </h2>
          </>
        ) : effectiveDmRecipient ? (
          <>
            <Avatar user={effectiveDmRecipient} size={24} decorative />
            <h2 style={styles.title}>{effectiveDmRecipient.username}</h2>
          </>
        ) : (
          <>
            <span style={styles.icon}>
              <HashtagIcon style={{ width: 18, height: 18 }} />
            </span>
            <h2 style={styles.title}>{room.name}</h2>
          </>
        )}
        {room.type === "dm" && conversation && (
          <button onClick={() => setShowAddMembers(true)} style={styles.addMembersBtn} aria-label="Add members">
            <UserPlusIcon style={{ width: 20, height: 20 }} />
          </button>
        )}
      </RoomHeader>
      {showAddMembers && conversation && (
        <AddMembersModal
          conversationRoomId={conversation.room.id}
          existingMemberIds={conversation.members.map((m) => m.id)}
          currentUserId={currentUserId}
          api={api}
          onMembersAdded={(updated) => onMembersUpdated?.(updated)}
          onClose={() => setShowAddMembers(false)}
        />
      )}
      <div ref={messagesRef} style={styles.messages} onScroll={handleScroll}>
        <div style={styles.spacer} />
        {hasMore && messages.length > 0 && (
          <button onClick={loadOlder} style={styles.loadMore}>
            Load older messages
          </button>
        )}
        {messages.map((msg, i) => {
          const showSeparator =
            lastReadRef.current &&
            msg.id !== lastReadRef.current &&
            i > 0 &&
            messages[i - 1].id === lastReadRef.current &&
            lastReadRef.current !== messages[messages.length - 1].id;

          return (
            <MessageItem
              key={msg.id}
              msg={msg}
              sender={usersById.get(msg.userId)}
              currentUserId={currentUserId}
              showUnreadSeparator={!!showSeparator}
              users={users}
              roles={roles}
              emojis={emojis}
              rooms={rooms}
              canManageMessages={permissions.manageMessages}
              onToggleReaction={handleToggleReaction}
              onUsernameClick={handleUsernameClick}
              onDeleteMessage={handleRequestDelete}
              onSendMessage={onSendMessage}
              onChannelClick={onChannelClick}
            />
          );
        })}
        {!initialLoading && messages.length === 0 && (
          <div style={styles.emptyState}>
            <p style={styles.emptyText}>No messages yet. Start the conversation.</p>
          </div>
        )}
        {popover && (
          <UserPopover
            user={popover.user}
            x={popover.x}
            y={popover.y}
            onClose={() => setPopover(null)}
            currentUserId={currentUserId}
            onSendMessage={onSendMessage}
          />
        )}
        <div />
      </div>
      {pendingDelete && (
        <DeleteMessageModal
          message={pendingDelete.message}
          sender={pendingDelete.sender}
          onConfirm={() => {
            handleDeleteMessage(pendingDelete.message.id);
            setPendingDelete(null);
          }}
          onClose={() => setPendingDelete(null)}
        />
      )}
      <form onSubmit={handleSend} style={styles.inputBar}>
        <MentionAutocomplete
          value={input}
          onChange={setInput}
          onSubmit={() => {
            const trimmed = input.trim();
            if (!trimmed || sending) return;
            handleSend({ preventDefault: () => { } } as React.FormEvent);
          }}
          users={users}
          roles={roles}
          rooms={rooms}
          emojis={emojis}
          placeholder={
            room.type === "dm"
              ? conversation && conversation.members.length > 2
                ? "Message group"
                : effectiveDmRecipient
                  ? `Message @${effectiveDmRecipient.username}`
                  : "Message"
              : `Message #${room.name}`
          }
          ariaLabel={
            room.type === "dm"
              ? conversation && conversation.members.length > 2
                ? "Message group"
                : effectiveDmRecipient
                  ? `Message ${effectiveDmRecipient.username}`
                  : "Message"
              : `Message ${room.name}`
          }
          disabled={sending}
          sending={sending}
        />
      </form>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: { display: "flex", flexDirection: "column", height: "100%", overflow: "hidden", background: "var(--surface-0)" },
  icon: { color: "var(--text-muted)", display: "inline-flex", alignItems: "center", justifyContent: "center" },
  title: { fontSize: "var(--font-size-lg)", fontWeight: 650, color: "var(--text-strong)" },
  addMembersBtn: { marginLeft: "auto", background: "none", border: "none", padding: "var(--space-1)", cursor: "pointer", color: "var(--text-secondary)", display: "flex", alignItems: "center" },
  messages: { flex: 1, overflow: "auto", padding: "var(--space-3) var(--space-3) var(--space-1)", display: "flex", flexDirection: "column", gap: "var(--space-3)" },
  spacer: { flex: 1 },
  loadMore: { alignSelf: "center", background: "var(--surface-2)", color: "var(--text-muted)", border: "1px solid var(--border)", padding: "6px 14px", borderRadius: "var(--radius-sm)", cursor: "pointer", fontSize: "var(--font-size-xs)", fontWeight: 600 },
  inputBar: { padding: "var(--space-1) var(--space-3) var(--space-3)", background: "var(--surface-0)" },
  emptyState: { display: "flex", alignItems: "center", justifyContent: "center" },
  emptyText: { color: "var(--text-muted)", fontSize: "var(--font-size-md)" },
};
