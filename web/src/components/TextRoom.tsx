import { useState, useEffect, useCallback, useRef } from "react";
import type { Room, Message, User } from "../types";
import { listMessages, sendMessage, connectRoomWS, listUsers } from "../api/client";
import { UsersIcon } from "@heroicons/react/24/outline";
import { useMembersDrawer } from "./MembersDrawerContext";
import MessageContent from "./MessageContent";
import MentionAutocomplete from "./MentionAutocomplete";
import Avatar from "./Avatar";
import UserPopover from "./UserPopover";

interface Props {
  room: Room;
  lastReadMsgId: string | null;
  onMarkRead: (roomId: string, msgId: string) => void;
  currentUserId: string;
}

export default function TextRoom({ room, lastReadMsgId, onMarkRead, currentUserId }: Props) {
  const { toggle, wide } = useMembersDrawer();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [oldestId, setOldestId] = useState<string | undefined>(undefined);
  const [hasMore, setHasMore] = useState(true);
  const [users, setUsers] = useState<User[]>([]);
  const [popover, setPopover] = useState<{ user: User; x: number; y: number } | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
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
        const msg: Message = JSON.parse(ev.data);
        setMessages((prev) => {
          if (prev.some((m) => m.id === msg.id)) return prev;
          return [...prev, msg];
        });
        shouldScroll.current = true;
        lastReadRef.current = msg.id;
        onMarkRead(room.id, msg.id);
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

  // Auto-scroll to bottom on new messages
  useEffect(() => {
    if (shouldScroll.current) {
      bottomRef.current?.scrollIntoView({ behavior: "auto" });
    }
  }, [messages]);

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

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <span style={styles.icon}>#</span>
        <h2 style={styles.title}>{room.name}</h2>
        {!wide && (
          <button onClick={toggle} style={styles.membersBtn} aria-label="Toggle members">
            <UsersIcon style={{ width: 20, height: 20 }} />
          </button>
        )}
      </div>
      <div style={styles.messages} onScroll={handleScroll}>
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

          return (
            <div key={msg.id}>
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
                }}
              >
                {sender && <Avatar user={sender} size={32} />}
                <div style={styles.messageBody}>
                  <div style={styles.messageHeader}>
                    <span
                      style={styles.username}
                      onClick={(e) => {
                        if (sender) {
                          setPopover({ user: sender, x: e.clientX, y: e.clientY });
                        }
                      }}
                    >
                      {msg.username}
                    </span>
                    <span style={styles.timestamp}>
                      {new Date(msg.createdAt).toLocaleTimeString()}
                    </span>
                  </div>
                  <MessageContent content={msg.content} users={users} />
                </div>
              </div>
            </div>
          );
        })}
        {popover && (
          <UserPopover
            user={popover.user}
            x={popover.x}
            y={popover.y}
            onClose={() => setPopover(null)}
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
          placeholder={`Message #${room.name}`}
          disabled={sending}
          sending={sending}
        />
      </form>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    display: "flex",
    flexDirection: "column",
    height: "100%",
  },
  header: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "16px 24px",
    borderBottom: "1px solid var(--border)",
  },
  icon: {
    color: "var(--text-secondary)",
    fontSize: 20,
    fontWeight: 700,
  },
  title: {
    fontSize: 18,
    fontWeight: 600,
  },
  membersBtn: {
    marginLeft: "auto",
    background: "none",
    border: "none",
    color: "var(--text-secondary)",
    cursor: "pointer",
    padding: 0,
    display: "flex",
    alignItems: "center",
  },
  messages: {
    flex: 1,
    overflow: "auto",
    padding: "16px 16px",
    display: "flex",
    flexDirection: "column",
    gap: 8,
  },
  loadMore: {
    alignSelf: "center",
    background: "var(--bg-tertiary)",
    color: "var(--text-secondary)",
    border: "none",
    padding: "6px 16px",
    borderRadius: 4,
    cursor: "pointer",
    fontSize: 13,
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
    gap: 8,
    lineHeight: 1.4,
    padding: "4px 8px",
    borderRadius: 4,
    margin: "0 -8px",
  },
  mentionHighlight: {
    background: "rgba(124, 58, 237, 0.08)",
  },
  messageBody: {
    minWidth: 0,
    flex: 1,
  },
  messageHeader: {
    display: "flex",
    alignItems: "baseline",
    gap: 6,
  },
  username: {
    fontWeight: 600,
    cursor: "pointer",
  },
  timestamp: {
    color: "var(--text-secondary)",
    fontSize: 12,
  },
  content: {
    marginTop: 2,
    whiteSpace: "pre-wrap",
    wordBreak: "break-word",
  },
  inputBar: {
    padding: "8px 8px",
  },
};
