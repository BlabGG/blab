import { useState, useEffect, useCallback, useRef } from "react";
import type { Room, Message, Reaction, ReactionUpdateEvent, User, Conversation } from "../types";
import { listMessages, sendMessage, connectRoomWS, toggleReaction, listUsers } from "../api/client";
import { haptic } from "../utils/haptic";
import { UsersIcon, FaceSmileIcon, UserPlusIcon, Bars3Icon, HashtagIcon } from "@heroicons/react/24/outline";
import AddMembersModal from "./AddMembersModal";
import EmojiPicker, { Theme } from "emoji-picker-react";
import { useMembersDrawer } from "./MembersDrawerContext";
import { useSidebarDrawer } from "./SidebarDrawerContext";
import MessageContent from "./MessageContent";
import MentionAutocomplete from "./MentionAutocomplete";
import Avatar from "./Avatar";
import UserPopover from "./UserPopover";
import { isElectron } from "../platform";

interface Props {
  room: Room;
  lastReadMsgId: string | null;
  onMarkRead: (roomId: string, msgId: string) => void;
  currentUserId: string;
  dmRecipient?: User;
  onSendMessage?: (user: User) => void;
  conversation?: Conversation;
  onMembersUpdated?: (conv: Conversation) => void;
}

export default function TextRoom({ room, lastReadMsgId, onMarkRead, currentUserId, dmRecipient, onSendMessage, conversation, onMembersUpdated }: Props) {
  const { toggle, wide } = useMembersDrawer();
  const { toggleSidebar, isMobile } = useSidebarDrawer();
  const [showAddMembers, setShowAddMembers] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [oldestId, setOldestId] = useState<string | undefined>(undefined);
  const [hasMore, setHasMore] = useState(true);
  const [users, setUsers] = useState<User[]>([]);
  const [popover, setPopover] = useState<{ user: User; x: number; y: number } | null>(null);
  const [hoveredMsgId, setHoveredMsgId] = useState<string | null>(null);
  const [pickerMsgId, setPickerMsgId] = useState<string | null>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const messagesRef = useRef<HTMLDivElement>(null);
  const shouldScroll = useRef(true);
  const lastReadRef = useRef(lastReadMsgId);

  useEffect(() => {
    listUsers().then(setUsers).catch(() => { });
  }, []);

  const loadMessages = useCallback(async () => {
    try {
      const data = await listMessages(room.id);
      const reversed = data.slice().reverse();
      setMessages(reversed);
      if (data.length > 0) {
        setOldestId(data[data.length - 1].id);
        // Mark as read — data[0] is the latest message (API returns newest-first)
        onMarkRead(room.id, data[0].id);
      }
      setHasMore(data.length === 50);
    } catch {
      /* ignore */
    }
  }, [room.id, onMarkRead]);

  useEffect(() => {
    loadMessages();
  }, [loadMessages]);

  // WebSocket subscription for real-time messages
  useEffect(() => {
    let unmounted = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout>;
    let backoff = 1000;

    function connect() {
      ws = connectRoomWS(room.id);
      ws.onmessage = (ev) => {
        type RoomWSEvent =
          | { type: "new_message"; payload: Message }
          | { type: "reaction_update"; payload: ReactionUpdateEvent };
        const event: RoomWSEvent = JSON.parse(ev.data);
        if (event.type === "new_message") {
          const msg = event.payload;
          setMessages((prev) => {
            if (prev.some((m) => m.id === msg.id)) return prev;
            return [...prev, msg];
          });
          shouldScroll.current = true;
          lastReadRef.current = msg.id;
          onMarkRead(room.id, msg.id);
        } else if (event.type === "reaction_update") {
          const { messageId, reactions } = event.payload;
          setMessages((prev) =>
            prev.map((m) => m.id === messageId ? { ...m, reactions: reactions ?? undefined } : m)
          );
        }
      };
      ws.onclose = () => {
        if (unmounted) return;
        reconnectTimer = setTimeout(() => {
          backoff = Math.min(backoff * 2, 30000);
          connect();
        }, backoff);
      };
      ws.onopen = () => {
        backoff = 1000;
      };
    }
    connect();

    return () => {
      unmounted = true;
      clearTimeout(reconnectTimer);
      if (ws) {
        if (ws.readyState === WebSocket.CONNECTING) {
          ws.onmessage = null;
          ws.onclose = null;
          ws.onopen = () => ws!.close();
        } else {
          ws.close();
        }
      }
    };
  }, [room.id, onMarkRead]);

  const scrollToBottom = useCallback(() => {
    const el = messagesRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, []);

  // Auto-scroll to bottom on new messages
  useEffect(() => {
    if (shouldScroll.current) {
      scrollToBottom();
    }
  }, [messages, scrollToBottom]);

  // Re-scroll to bottom when the virtual keyboard opens/closes (viewport resize)
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const onResize = () => {
      if (shouldScroll.current) scrollToBottom();
    };
    vv.addEventListener("resize", onResize);
    return () => vv.removeEventListener("resize", onResize);
  }, [scrollToBottom]);

  const handleLoadOlder = async () => {
    if (!oldestId) return;
    try {
      const data = await listMessages(room.id, oldestId);
      const older = data.slice().reverse();
      if (older.length > 0) {
        setOldestId(data[data.length - 1].id);
        setMessages((prev) => [...older, ...prev]);
        shouldScroll.current = false;
      }
      setHasMore(data.length === 50);
    } catch {
      /* ignore */
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || sending) return;
    setSending(true);
    try {
      await sendMessage(room.id, trimmed);
      setInput("");
      shouldScroll.current = true;
      haptic("light");
    } catch {
      /* ignore */
    } finally {
      setSending(false);
    }
  };

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    shouldScroll.current = el.scrollHeight - el.scrollTop - el.clientHeight < 50;
  };

  const handleToggleReaction = async (messageId: string, emoji: string) => {
    try {
      const { reactions } = await toggleReaction(room.id, messageId, emoji);
      haptic("light");
      setMessages((prev) =>
        prev.map((m) => m.id === messageId ? { ...m, reactions: reactions ?? undefined } : m)
      );
    } catch { /* ignore */ }
  };

  // Close emoji picker on outside click
  useEffect(() => {
    if (!pickerMsgId) return;
    const handler = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setPickerMsgId(null);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [pickerMsgId]);
  const headerStyle = isElectron && isMobile
    ? { ...styles.header, paddingTop: "24px", paddingLeft: "50px" }
    : styles.header;

  return (
    <div style={styles.container}>
      <div style={headerStyle}>
        {isMobile && (
          <button className="ui-icon-btn" onClick={toggleSidebar} style={styles.hamburgerBtn} aria-label="Open sidebar">
            <Bars3Icon style={{ width: 24, height: 24 }} />
          </button>
        )}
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
        ) : dmRecipient ? (
          <>
            <Avatar user={dmRecipient} size={24} />
            <h2 style={styles.title}>{dmRecipient.username}</h2>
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
          <button className="ui-icon-btn" onClick={() => setShowAddMembers(true)} style={styles.membersBtn} aria-label="Add members">
            <UserPlusIcon style={{ width: 20, height: 20 }} />
          </button>
        )}
        {!wide && (
          <button className="ui-icon-btn" onClick={toggle} style={styles.membersBtn} aria-label="Toggle members">
            <UsersIcon style={{ width: 20, height: 20 }} />
          </button>
        )}
      </div>
      {showAddMembers && conversation && (
        <AddMembersModal
          conversationRoomId={conversation.room.id}
          existingMemberIds={conversation.members.map((m) => m.id)}
          currentUserId={currentUserId}
          onMembersAdded={(updated) => onMembersUpdated?.(updated)}
          onClose={() => setShowAddMembers(false)}
        />
      )}
      <div ref={messagesRef} style={styles.messages} onScroll={handleScroll}>
        <div style={styles.spacer} />
        {hasMore && messages.length > 0 && (
          <button onClick={handleLoadOlder} style={styles.loadMore}>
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
          const sender = users.find((u) => u.id === msg.userId);
          const isHovered = hoveredMsgId === msg.id;

          return (
            <div
              key={msg.id}
              onMouseEnter={() => setHoveredMsgId(msg.id)}
              onMouseLeave={() => { if (pickerMsgId !== msg.id) setHoveredMsgId(null); }}
              style={{ position: "relative" }}
            >
              {showSeparator && (
                <div style={styles.unreadSeparator}>
                  <div style={styles.unreadLine} />
                  <span style={styles.unreadLabel}>unread</span>
                  <div style={styles.unreadLine} />
                </div>
              )}
              <div
                style={{
                  ...styles.message,
                  ...(msg.mentions?.includes(currentUserId)
                    ? styles.mentionHighlight
                    : {}),
                  ...(isHovered ? styles.messageHovered : {}),
                }}
              >
                {sender && <Avatar user={sender} size={32} />}
                <div style={styles.messageBody}>
                  <div style={styles.messageHeader}>
                    <button
                      type="button"
                      style={styles.username}
                      onClick={(e) => {
                        if (sender) {
                          setPopover({ user: sender, x: e.clientX, y: e.clientY });
                        }
                      }}
                      aria-label={`View profile for ${msg.username}`}
                    >
                      {msg.username}
                    </button>
                    <span style={styles.timestamp}>
                      {new Date(msg.createdAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
                    </span>
                  </div>
                  <MessageContent content={msg.content} users={users} />
                  {msg.reactions && msg.reactions.length > 0 && (
                    <div style={styles.reactionsRow}>
                      {msg.reactions.map((r) => (
                        <ReactionChip
                          key={r.emoji}
                          reaction={r}
                          active={r.userIds.includes(currentUserId)}
                          users={users}
                          onClick={() => handleToggleReaction(msg.id, r.emoji)}
                        />
                      ))}
                    </div>
                  )}
                </div>
                {(isHovered || isMobile) && (
                  <button
                    className="ui-icon-btn"
                    style={styles.reactionBtn}
                    onClick={() => setPickerMsgId(pickerMsgId === msg.id ? null : msg.id)}
                    aria-label="Add reaction"
                  >
                    <FaceSmileIcon style={{ width: 18, height: 18 }} />
                  </button>
                )}
              </div>
              {pickerMsgId === msg.id && (
                <div ref={pickerRef} style={styles.pickerWrap}>
                  <EmojiPicker
                    theme={Theme.DARK}
                    onEmojiClick={(emojiData) => {
                      handleToggleReaction(msg.id, emojiData.emoji);
                      setPickerMsgId(null);
                    }}
                    width={320}
                    height={400}
                  />
                </div>
              )}
            </div>
          );
        })}
        {messages.length === 0 && (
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
        <div ref={bottomRef} />
      </div>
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
          placeholder={
            room.type === "dm"
              ? conversation && conversation.members.length > 2
                ? "Message group"
                : dmRecipient
                  ? `Message @${dmRecipient.username}`
                  : "Message"
              : `Message #${room.name}`
          }
          disabled={sending}
          sending={sending}
        />
      </form>
    </div>
  );
}

function ReactionChip({ reaction, active, users, onClick }: {
  reaction: Reaction;
  active: boolean;
  users: User[];
  onClick: () => void;
}) {
  const [showTooltip, setShowTooltip] = useState(false);
  const names = reaction.userIds
    .map((id) => users.find((u) => u.id === id)?.username ?? "Unknown")
    .join(", ");

  return (
    <div style={{ position: "relative", display: "inline-block" }}>
      <button
        style={{
          ...styles.reactionChip,
          ...(active ? styles.reactionChipActive : {}),
        }}
        onClick={onClick}
        onMouseEnter={() => setShowTooltip(true)}
        onMouseLeave={() => setShowTooltip(false)}
      >
        <span>{reaction.emoji}</span>
        <span style={styles.reactionCount}>{reaction.count}</span>
      </button>
      {showTooltip && (
        <div style={styles.reactionTooltip}>{names}</div>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    display: "flex",
    flexDirection: "column",
    height: "100%",
    overflow: "hidden",
  },
  header: {
    display: "flex",
    alignItems: "center",
    height: "var(--panel-header-height)",
    gap: 10,
    padding: "0 16px",
    flexShrink: 0,
    borderBottom: "1px solid var(--border)",
    background: "var(--surface-0)",
  },
  icon: {
    color: "var(--text-muted)",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    fontSize: 17,
    fontWeight: 650,
    color: "var(--text-strong)",
  },
  membersBtn: {
    marginLeft: "auto",
    background: "none",
    border: "none",
    width: 32,
    height: 32,
    color: "var(--text-muted)",
    cursor: "pointer",
    padding: 0,
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    borderRadius: "var(--radius-sm)",
  },
  messages: {
    flex: 1,
    overflow: "auto",
    padding: "18px 18px 16px",
    display: "flex",
    flexDirection: "column",
    gap: 10,
  },
  spacer: {
    flex: 1,
  },
  loadMore: {
    alignSelf: "center",
    background: "var(--surface-2)",
    color: "var(--text-muted)",
    border: "1px solid var(--border)",
    padding: "6px 14px",
    borderRadius: "var(--radius-sm)",
    cursor: "pointer",
    fontSize: 12,
    fontWeight: 600,
  },
  unreadSeparator: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    margin: "4px 0",
  },
  unreadLine: {
    flex: 1,
    height: 1,
    background: "var(--danger)",
  },
  unreadLabel: {
    color: "var(--danger)",
    fontSize: 11,
    fontWeight: 600,
    textTransform: "uppercase" as const,
    flexShrink: 0,
  },
  message: {
    display: "flex",
    alignItems: "flex-start",
    gap: 10,
    lineHeight: 1.45,
    padding: "6px 10px",
    borderRadius: "var(--radius-sm)",
    margin: "0 -10px",
  },
  mentionHighlight: {
    background: "rgba(109, 94, 252, 0.12)",
  },
  messageBody: {
    minWidth: 0,
    flex: 1,
  },
  messageHeader: {
    display: "flex",
    alignItems: "baseline",
    gap: 8,
  },
  username: {
    background: "transparent",
    border: "none",
    padding: 0,
    fontWeight: 650,
    color: "var(--text-strong)",
    cursor: "pointer",
    lineHeight: 1.2,
  },
  timestamp: {
    color: "var(--text-subtle)",
    fontSize: 11,
    letterSpacing: 0.2,
  },
  content: {
    marginTop: 2,
    whiteSpace: "pre-wrap",
    wordBreak: "break-word",
  },
  inputBar: {
    padding: "10px 12px 12px",
    borderTop: "1px solid var(--border)",
    background: "var(--surface-0)",
  },
  messageHovered: {
    background: "rgba(156, 166, 199, 0.08)",
  },
  reactionBtn: {
    position: "absolute" as const,
    top: 4,
    right: 4,
    background: "var(--surface-2)",
    border: "1px solid var(--border)",
    borderRadius: "var(--radius-sm)",
    color: "var(--text-muted)",
    cursor: "pointer",
    padding: "4px 5px",
    display: "flex",
    alignItems: "center",
  },
  pickerWrap: {
    position: "absolute" as const,
    right: 0,
    bottom: "100%",
    zIndex: 100,
    marginBottom: 4,
  },
  reactionsRow: {
    display: "flex",
    flexWrap: "wrap" as const,
    gap: 4,
    marginTop: 4,
  },
  reactionChip: {
    display: "inline-flex",
    alignItems: "center",
    gap: 4,
    padding: "3px 8px",
    borderRadius: 12,
    border: "1px solid var(--border)",
    background: "var(--surface-2)",
    cursor: "pointer",
    fontSize: 12,
    color: "var(--text-normal)",
    lineHeight: 1.4,
  },
  reactionChipActive: {
    borderColor: "var(--accent)",
    background: "rgba(109, 94, 252, 0.16)",
  },
  reactionCount: {
    fontSize: 12,
    color: "var(--text-muted)",
  },
  hamburgerBtn: {
    background: "none",
    border: "none",
    color: "var(--text-muted)",
    width: 32,
    height: 32,
    padding: 0,
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    cursor: "pointer",
    borderRadius: "var(--radius-sm)",
  },
  reactionTooltip: {
    position: "absolute" as const,
    bottom: "100%",
    left: "50%",
    transform: "translateX(-50%)",
    background: "var(--surface-overlay)",
    border: "1px solid var(--border)",
    borderRadius: "var(--radius-sm)",
    padding: "4px 8px",
    fontSize: 12,
    color: "var(--text-normal)",
    whiteSpace: "nowrap" as const,
    zIndex: 101,
    marginBottom: 4,
    pointerEvents: "none" as const,
  },
  emptyState: {
    margin: "auto",
    textAlign: "center",
    paddingBottom: 40,
  },
  emptyText: {
    color: "var(--text-subtle)",
    fontSize: 14,
  },
};
