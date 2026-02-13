import { useEffect, useRef } from "react";
import type { User } from "../types";
import Avatar from "./Avatar";

const ACTIVE_THRESHOLD = 5 * 60 * 1000; // 5 minutes

interface Props {
  user: User;
  x: number;
  y: number;
  onClose: () => void;
}

export default function UserPopover({ user, x, y, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handle = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    document.addEventListener("mousedown", handle);
    return () => document.removeEventListener("mousedown", handle);
  }, [onClose]);

  const cardW = 220;
  const cardH = 100;
  const left = Math.min(x, window.innerWidth - cardW - 8);
  const top = Math.min(y, window.innerHeight - cardH - 8);

  const isActive =
    !!user.lastSeenAt &&
    Date.now() - new Date(user.lastSeenAt).getTime() < ACTIVE_THRESHOLD;

  return (
    <div ref={ref} style={{ ...styles.card, left, top }}>
      <div style={styles.header}>
        <Avatar user={user} size={36} />
        <div style={styles.info}>
          <span style={styles.name}>{user.username}</span>
          <div style={styles.statusRow}>
            <span
              style={{
                ...styles.statusDot,
                background: isActive ? "#3ba55d" : "#747f8d",
              }}
            />
            <span style={styles.statusText}>
              {isActive ? "Online" : "Offline"}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  card: {
    position: "fixed",
    zIndex: 200,
    width: 220,
    background: "var(--bg-secondary)",
    border: "1px solid var(--border)",
    borderRadius: 8,
    padding: 12,
    display: "flex",
    flexDirection: "column",
    gap: 10,
    boxShadow: "0 4px 16px rgba(0,0,0,0.3)",
  },
  header: {
    display: "flex",
    alignItems: "center",
    gap: 10,
  },
  info: {
    display: "flex",
    flexDirection: "column",
    gap: 2,
    minWidth: 0,
  },
  name: {
    fontSize: 14,
    fontWeight: 600,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  statusRow: {
    display: "flex",
    alignItems: "center",
    gap: 6,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: "50%",
    flexShrink: 0,
  },
  statusText: {
    fontSize: 12,
    color: "var(--text-secondary)",
  },
};
