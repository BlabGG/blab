import { useState, useEffect, useMemo } from "react";
import { listUsers } from "../api/client";
import type { User } from "../types";
import Avatar from "./Avatar";
import { ArrowRightIcon } from "@heroicons/react/24/outline";
import { useMembersDrawer } from "./MembersDrawerContext";
import UserPopover from "./UserPopover";
import { useApp } from "../contexts/AppContext";
import { useGlobalEvents } from "../contexts/GlobalEventsContext";
import { getUserDisplayRole } from "../utils/roleDisplay";
import { logError } from "../utils/logger";

const POLL_INTERVAL = 30_000;
const ACTIVE_THRESHOLD = 5 * 60 * 1000; // 5 minutes

interface Props {
  refreshToken?: number;
  currentUserId?: string;
  onSendMessage?: (user: User) => void;
}

export default function MemberList({ refreshToken, currentUserId, onSendMessage }: Props) {
  const { toggle, wide } = useMembersDrawer();
  const { roles } = useApp();
  const { addListener } = useGlobalEvents();
  const [users, setUsers] = useState<User[]>([]);
  const [popover, setPopover] = useState<{ user: User; x: number; y: number } | null>(null);
  const [roleVersion, setRoleVersion] = useState(0);

  useEffect(() => {
    const bump = () => setRoleVersion((n) => n + 1);
    const unsubs = [
      addListener("role_updated", bump),
      addListener("role_member_added", bump),
      addListener("role_member_removed", bump),
    ];
    return () => unsubs.forEach((u) => u());
  }, [addListener]);

  useEffect(() => {
    let active = true;
    const fetch = () => {
      listUsers()
        .then((u) => active && setUsers(u))
        .catch((e) => logError("MemberList.listUsers", e));
    };
    fetch();
    const id = setInterval(fetch, POLL_INTERVAL);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [refreshToken, roleVersion]);

  const isActive = (u: User) => {
    if (!u.lastSeenAt) return false;
    return Date.now() - new Date(u.lastSeenAt).getTime() < ACTIVE_THRESHOLD;
  };

  // Group users by displaySeparately roles
  const displaySepRoles = useMemo(() =>
    roles
      .filter((r) => r.displaySeparately)
      .sort((a, b) => a.position - b.position),
    [roles]
  );

  const groups = useMemo(() => {
    const result: { label: string; color?: string; users: User[] }[] = [];
    const assigned = new Set<string>();

    for (const role of displaySepRoles) {
      const roleUsers = users.filter((u) => {
        if (assigned.has(u.id)) return false;
        return u.roles?.some((r) => r.id === role.id);
      });
      if (roleUsers.length > 0) {
        roleUsers.forEach((u) => assigned.add(u.id));
        result.push({ label: role.name, color: role.color || undefined, users: roleUsers });
      }
    }

    const ungrouped = users.filter((u) => !assigned.has(u.id));
    if (ungrouped.length > 0) {
      result.push({ label: "Members", users: ungrouped });
    }

    return result;
  }, [users, displaySepRoles]);

  const renderUser = (u: User) => {
    const display = getUserDisplayRole(u);
    return (
      <button
        key={u.id}
        className="ui-list-item"
        style={styles.member}
        aria-label={`Open profile for ${u.username}`}
        onClick={(e) => {
          setPopover({ user: u, x: e.clientX, y: e.clientY });
        }}
      >
        <div style={styles.avatarWrap}>
          <Avatar user={u} size={32} />
          {isActive(u) && <span style={styles.dot} />}
        </div>
        <span style={{ ...styles.username, ...(display.color ? { color: display.color } : {}) }}>
          {u.username}{display.icon ? ` ${display.icon}` : ""}
        </span>
      </button>
    );
  };

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <span>Members - {users.length}</span>
        {!wide && (
          <button className="ui-icon-btn" onClick={toggle} style={styles.closeBtn} aria-label="Hide members">
            <ArrowRightIcon style={{ width: 18, height: 18 }} />
          </button>
        )}
      </div>
      <div style={styles.list}>
        {groups.length > 1 ? (
          groups.map((g) => (
            <div key={g.label}>
              <div style={{ ...styles.groupHeader, ...(g.color ? { color: g.color } : {}) }}>
                {g.label} — {g.users.length}
              </div>
              {g.users.map(renderUser)}
            </div>
          ))
        ) : (
          users.map(renderUser)
        )}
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
    height: "var(--panel-header-height)",
    padding: "0 14px",
    fontSize: 13,
    fontWeight: 700,
    lineHeight: 1,
    color: "var(--text-muted)",
    textTransform: "uppercase",
    letterSpacing: "0.06em",
    borderBottom: "1px solid var(--border)",
  },
  closeBtn: {
    marginLeft: "auto",
    background: "none",
    border: "none",
    color: "var(--text-muted)",
    cursor: "pointer",
    padding: 4,
    display: "flex",
    alignItems: "center",
    borderRadius: "var(--radius-sm)",
  },
  list: {
    flex: 1,
    overflowY: "auto",
    padding: "8px",
  },
  groupHeader: {
    padding: "10px 10px 4px",
    fontSize: 11,
    fontWeight: 700,
    textTransform: "uppercase" as const,
    letterSpacing: "0.06em",
    color: "var(--text-muted)",
  },
  member: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    width: "100%",
    padding: "7px 10px",
    borderRadius: "var(--radius-sm)",
    border: "none",
    textAlign: "left",
    background: "transparent",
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
    background: "var(--status-online)",
    border: "2px solid var(--surface-1)",
  },
  username: {
    fontSize: 14,
    fontWeight: 550,
    color: "var(--text-normal)",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
};
