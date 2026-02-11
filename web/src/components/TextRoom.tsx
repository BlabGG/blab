import { useState, useEffect, useCallback, useRef } from "react";
import type { Room, Message } from "../types";
import { listMessages, sendMessage, connectRoomWS } from "../api/client";
import { UsersIcon } from "@heroicons/react/24/outline";
import { useMembersDrawer } from "./MembersDrawerContext";

interface Props {
  room: Room;
}

export default function TextRoom({ room }: Props) {
  const { toggle, wide } = useMembersDrawer();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [oldestId, setOldestId] = useState<string | undefined>(undefined);
  const [hasMore, setHasMore] = useState(true);
  const bottomRef = useRef<HTMLDivElement>(null);
  const shouldScroll = useRef(true);

  const loadMessages = useCallback(async () => {
    try {
      const data = await listMessages(room.id);
      setMessages(data.slice().reverse());
      if (data.length > 0) {
        setOldestId(data[data.length - 1].id);
      }
      setHasMore(data.length === 50);
    } catch {
      /* ignore */
    }
  }, [room.id]);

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
  }, [room.id]);

  // Auto-scroll to bottom on new messages
  useEffect(() => {
    if (shouldScroll.current) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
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
        {messages.map((msg) => (
          <div key={msg.id} style={styles.message}>
            <span style={styles.username}>{msg.username}</span>
            <span style={styles.timestamp}>
              {new Date(msg.createdAt).toLocaleTimeString()}
            </span>
            <div style={styles.content}>{msg.content}</div>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>
      <form onSubmit={handleSend} style={styles.inputBar}>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={`Message #${room.name}`}
          maxLength={2000}
          style={styles.input}
        />
        <button type="submit" disabled={!input.trim() || sending} style={styles.sendBtn}>
          Send
        </button>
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
    padding: "16px 24px",
    display: "flex",
    flexDirection: "column",
    gap: 12,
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
  message: {
    lineHeight: 1.4,
  },
  username: {
    fontWeight: 600,
    marginRight: 8,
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
    display: "flex",
    gap: 8,
    padding: "12px 24px",
    borderTop: "1px solid var(--border)",
  },
  input: {
    flex: 1,
    minWidth: 0,
    padding: "10px 14px",
    fontSize: 14,
  },
  sendBtn: {
    background: "var(--accent)",
    color: "white",
    padding: "10px 20px",
    fontWeight: 600,
  },
};
