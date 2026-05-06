import { useEffect, useRef } from "react";
import type { User } from "../../types";
import Avatar from "./Avatar";
import RoleIcon from "./RoleIcon";
import { useServerStore } from "../../stores/serverStore";
import { getUserDisplayRole } from "../../utils/roleDisplay";

const ACTIVE_THRESHOLD = 5 * 60 * 1000; // 5 minutes

interface Props {
  user: User;
  x: number;
  y: number;
  onClose: () => void;
  currentUserId?: string;
  onSendMessage?: (user: User) => void;
}

export default function UserPopover({ user, x, y, onClose, currentUserId, onSendMessage }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const emojis = useServerStore((s) => s.emojis);

  useEffect(() => {
    const handle = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    document.addEventListener("mousedown", handle);
    return () => document.removeEventListener("mousedown", handle);
  }, [onClose]);

  const userDisplay = getUserDisplayRole(user);
  const showMessageBtn = onSendMessage && currentUserId && user.id !== currentUserId;
  const hasRoles = user.roles && user.roles.length > 0;
  const cardW = 220;
  const cardH = (showMessageBtn ? 140 : 100) + (hasRoles ? 30 : 0);
  const left = Math.min(x, window.innerWidth - cardW - 8);
  const top = Math.min(y, window.innerHeight - cardH - 8);

  const isActive =
    !!user.lastSeenAt &&
    Date.now() - new Date(user.lastSeenAt).getTime() < ACTIVE_THRESHOLD;

  return (
    <div ref={ref} style={{ ...styles.card, left, top }}>
      <div style={styles.header}>
        <Avatar user={user} size={36} decorative />
        <div style={styles.info}>
          <span style={{ ...styles.name, ...(userDisplay.color ? { color: userDisplay.color } : {}) }}>
            {userDisplay.icon && (
              <RoleIcon
                icon={userDisplay.icon}
                emojis={emojis}
                size={14}
                style={styles.leadingRoleIcon}
              />
            )}
            {user.username}
          </span>
          <div style={styles.statusRow}>
            <span
              style={{
                ...styles.statusDot,
                background: isActive ? "var(--status-online)" : "var(--text-subtle)",
              }}
            />
            <span style={styles.statusText}>
              {isActive ? "Online" : "Offline"}
            </span>
          </div>
        </div>
      </div>
      {hasRoles && (
        <div style={styles.roleBadges}>
          {user.roles!.map((r) => (
            <span key={r.id} style={{ ...styles.roleBadge, ...(r.color ? { borderColor: r.color, color: r.color } : {}) }}>
              {r.icon && (
                <RoleIcon
                  icon={r.icon}
                  emojis={emojis}
                  size={12}
                  style={styles.leadingRoleIcon}
                />
              )}
              {r.name}
            </span>
          ))}
        </div>
      )}
      {showMessageBtn && (
        <button
          style={styles.messageBtn}
          onClick={() => {
            onSendMessage(user);
            onClose();
          }}
        >
          Message
        </button>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  card: {
    position: "fixed",
    zIndex: 200,
    width: 220,
    background: "var(--surface-overlay)",
    border: "1px solid var(--border-strong)",
    borderRadius: "var(--radius-md)",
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
    fontWeight: 650,
    color: "var(--text-strong)",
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
    color: "var(--text-muted)",
  },
  roleBadges: {
    display: "flex",
    flexWrap: "wrap" as const,
    gap: 4,
  },
  roleBadge: {
    display: "inline-flex",
    alignItems: "center",
    fontSize: 11,
    fontWeight: 600,
    padding: "2px 6px",
    borderRadius: 4,
    border: "1px solid var(--border)",
    color: "var(--text-muted)",
    background: "var(--surface-2)",
  },
  leadingRoleIcon: { marginRight: 4 },
  messageBtn: {
    width: "100%",
    padding: "7px 0",
    background: "var(--accent)",
    color: "white",
    border: "none",
    borderRadius: "var(--radius-sm)",
    fontSize: 13,
    fontWeight: 650,
    cursor: "pointer",
  },
};
