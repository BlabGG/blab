import { useState, useEffect } from "react";
import { listUsers } from "../api/client";
import type { User } from "../types";
import Avatar from "./Avatar";
import { ArrowRightIcon } from "@heroicons/react/24/outline";
import { useMembersDrawer } from "./MembersDrawerContext";
import UserPopover from "./UserPopover";

const POLL_INTERVAL = 30_000;
const ACTIVE_THRESHOLD = 5 * 60 * 1000; // 5 minutes

interface Props {
  refreshToken?: number;
  currentUserId?: string;
  onSendMessage?: (user: User) => void;
}

export default function MemberList({ refreshToken, currentUserId, onSendMessage }: Props) {
  const { toggle, wide } = useMembersDrawer();
  const [users, setUsers] = useState<User[]>([]);
  const [popover, setPopover] = useState<{ user: User; x: number; y: number } | null>(null);

  useEffect(() => {
    let active = true;
    const fetch = () => {
      listUsers()
        .then((u) => active && setUsers(u))
        .catch(() => {});
    };
    fetch();
    const id = setInterval(fetch, POLL_INTERVAL);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [refreshToken]);

  const isActive = (u: User) => {
    if (!u.lastSeenAt) return false;
    return Date.now() - new Date(u.lastSeenAt).getTime() < ACTIVE_THRESHOLD;
  };

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <span>Members — {users.length}</span>
        {!wide && (
          <button onClick={toggle} style={styles.closeBtn} aria-label="Hide members">
            <ArrowRightIcon style={{ width: 18, height: 18 }} />
          </button>
        )}
      </div>
      <div style={styles.list}>
        {users.map((u) => (
          <div
            key={u.id}
            style={styles.member}
            onClick={(e) => {
              setPopover({ user: u, x: e.clientX, y: e.clientY });
            }}
          >
            <div style={styles.avatarWrap}>
              <Avatar user={u} size={32} />
              {isActive(u) && <span style={styles.dot} />}
            </div>
            <span style={styles.username}>{u.username}</span>
          </div>
        ))}
      </div>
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
    padding: "16px",
    fontSize: 13,
    fontWeight: 600,
    lineHeight: "24px",
    color: "var(--text-secondary)",
    textTransform: "uppercase",
    letterSpacing: "0.5px",
    borderBottom: "1px solid var(--border)",
  },
  closeBtn: {
    marginLeft: "auto",
    background: "none",
    border: "none",
    color: "var(--text-secondary)",
    cursor: "pointer",
    padding: 0,
    display: "flex",
    alignItems: "center",
  },
  list: {
    flex: 1,
    overflowY: "auto",
    padding: "8px 0",
  },
  member: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "6px 16px",
    cursor: "pointer",
  },
  avatarWrap: {
    position: "relative",
    flexShrink: 0,
  },
  avatar: {
    width: 32,
    height: 32,
    borderRadius: "50%",
    background: "var(--accent)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontWeight: 700,
    fontSize: 14,
  },
  dot: {
    position: "absolute",
    bottom: 0,
    right: 0,
    width: 10,
    height: 10,
    borderRadius: "50%",
    background: "#3ba55d",
    border: "2px solid var(--bg-secondary)",
  },
  username: {
    fontSize: 14,
    fontWeight: 500,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
};
