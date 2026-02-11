import { useState, useEffect } from "react";
import { listUsers } from "../api/client";
import type { User } from "../types";
import Avatar from "./Avatar";

const POLL_INTERVAL = 30_000;
const ACTIVE_THRESHOLD = 5 * 60 * 1000; // 5 minutes

interface Props {
  refreshToken?: number;
}

export default function MemberList({ refreshToken }: Props = {}) {
  const [users, setUsers] = useState<User[]>([]);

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
        Members — {users.length}
      </div>
      <div style={styles.list}>
        {users.map((u) => (
          <div key={u.id} style={styles.member}>
            <div style={styles.avatarWrap}>
              <Avatar user={u} size={32} />
              {isActive(u) && <span style={styles.dot} />}
            </div>
            <span style={styles.username}>{u.username}</span>
          </div>
        ))}
      </div>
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
    padding: "16px",
    fontSize: 13,
    fontWeight: 600,
    lineHeight: "24px",
    color: "var(--text-secondary)",
    textTransform: "uppercase",
    letterSpacing: "0.5px",
    borderBottom: "1px solid var(--border)",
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
