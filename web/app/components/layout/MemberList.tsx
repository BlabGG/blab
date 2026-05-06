import { useState, useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import type { User } from "../../types";
import type { ScopedApi } from "../../services/api/client";
import { useServerStore } from "../../stores/serverStore";
import { useUIStore } from "../../stores/uiStore";
import Avatar from "../shared/Avatar";
import { ArrowRightIcon } from "@heroicons/react/24/outline";
import UserPopover from "../shared/UserPopover";
import RoleIcon from "../shared/RoleIcon";
import { getUserDisplayRole } from "../../utils/roleDisplay";
import { logError } from "../../utils/logger";

const POLL_INTERVAL = 30_000;
const ACTIVE_THRESHOLD = 5 * 60 * 1000;

interface Props {
  api: ScopedApi;
  currentUserId?: string;
  onSendMessage?: (user: User) => void;
}

export default function MemberList({ api, currentUserId, onSendMessage }: Props) {
  const membersOpen = useUIStore((s) => s.membersOpen);
  const membersWide = useUIStore((s) => s.membersWide);
  const toggleMembers = () => useUIStore.setState({ membersOpen: !membersOpen });
  const roles = useServerStore((s) => s.roles);
  const users = useServerStore((s) => s.users);
  const emojis = useServerStore((s) => s.emojis);
  const [popover, setPopover] = useState<{ user: User; x: number; y: number } | null>(null);

  // Poll for fresh user data (presence updates) and update the store
  useEffect(() => {
    if (!api) return;
    let active = true;
    const id = setInterval(() => {
      api.listUsers()
        .then((u) => active && useServerStore.getState().setUsers(u))
        .catch((e) => logError("MemberList.listUsers", e));
    }, POLL_INTERVAL);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [api]);

  const isActive = (u: User) => {
    if (!u.lastSeenAt) return false;
    return Date.now() - new Date(u.lastSeenAt).getTime() < ACTIVE_THRESHOLD;
  };

  const displaySepRoles = useMemo(() =>
    roles
      .filter((r) => r.displaySeparately)
      .sort((a, b) => a.position - b.position),
    [roles]
  );

  const groups = useMemo(() => {
    const result: { label: string; color?: string; icon?: string; users: User[] }[] = [];
    const assigned = new Set<string>();

    for (const role of displaySepRoles) {
      const roleUsers = users.filter((u) => {
        if (assigned.has(u.id)) return false;
        return u.roles?.some((r) => r.id === role.id);
      });
      if (roleUsers.length > 0) {
        roleUsers.forEach((u) => assigned.add(u.id));
        result.push({
          label: role.name,
          color: role.color || undefined,
          icon: role.icon || undefined,
          users: roleUsers,
        });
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
        {u.nameplate && (
          <div
            style={{
              ...styles.nameplateBg,
              backgroundImage: `url(/nameplates/${u.nameplate}.svg)`,
            }}
          />
        )}
        <div style={styles.memberContent}>
          <div style={styles.avatarWrap}>
            <Avatar user={u} size={32} decorative />
            {isActive(u) && <span style={styles.dot} />}
          </div>
          <span
            style={{
              ...styles.username,
              ...(display.color ? { color: display.color } : {}),
              ...(u.nameplate ? styles.usernameShadow : {}),
            }}
          >
            {u.username}
            {display.icon && (
              <RoleIcon
                icon={display.icon}
                emojis={emojis}
                size={14}
                style={styles.inlineRoleIcon}
              />
            )}
          </span>
        </div>
      </button>
    );
  };

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <span>Members - {users.length}</span>
        {!membersWide && (
          <button className="ui-icon-btn" onClick={toggleMembers} style={styles.closeBtn} aria-label="Hide members">
            <ArrowRightIcon style={{ width: 18, height: 18 }} />
          </button>
        )}
      </div>
      <div style={styles.list}>
        {groups.length > 1 ? (
          groups.map((g) => (
            <div key={g.label}>
              <div style={{ ...styles.groupHeader, ...(g.color ? { color: g.color } : {}) }}>
                {g.icon && (
                  <RoleIcon
                    icon={g.icon}
                    emojis={emojis}
                    size={12}
                    style={styles.leadingRoleIcon}
                  />
                )}
                {g.label} — {g.users.length}
              </div>
              {g.users.map(renderUser)}
            </div>
          ))
        ) : (
          users.map(renderUser)
        )}
      </div>
      {popover && createPortal(
        <UserPopover
          user={popover.user}
          x={popover.x}
          y={popover.y}
          onClose={() => setPopover(null)}
          currentUserId={currentUserId}
          onSendMessage={onSendMessage}
        />,
        document.body,
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: { display: "flex", flexDirection: "column", height: "100%" },
  header: { display: "flex", alignItems: "center", height: "var(--panel-header-height)", padding: "0 14px", fontSize: "var(--font-size-sm)", fontWeight: 700, lineHeight: "var(--line-height-tight)", color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.06em" },
  closeBtn: { marginLeft: "auto", background: "none", border: "none", color: "var(--text-muted)", cursor: "pointer", padding: "var(--space-1)", display: "flex", alignItems: "center", borderRadius: "var(--radius-sm)" },
  list: { flex: 1, overflowY: "auto", padding: "var(--space-2)" },
  groupHeader: { display: "flex", alignItems: "center", padding: "10px 10px var(--space-1)", fontSize: "var(--font-size-2xs)", fontWeight: 700, textTransform: "uppercase" as const, letterSpacing: "0.06em", color: "var(--text-muted)" },
  member: { position: "relative", display: "flex", alignItems: "center", width: "100%", padding: 0, borderRadius: "var(--radius-sm)", border: "none", textAlign: "left", background: "transparent", cursor: "pointer", overflow: "hidden" },
  nameplateBg: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundSize: "cover", backgroundPosition: "center", maskImage: "linear-gradient(to right, transparent 20%, black 80%)", WebkitMaskImage: "linear-gradient(to right, transparent 20%, black 80%)" },
  memberContent: { position: "relative", display: "flex", alignItems: "center", gap: 10, padding: "7px 10px", zIndex: 1, width: "100%" },
  avatarWrap: { position: "relative", flexShrink: 0 },
  dot: { position: "absolute", bottom: 0, right: 0, width: 10, height: 10, borderRadius: "50%", background: "var(--status-online)", border: "2px solid var(--surface-1)" },
  username: { fontSize: "var(--font-size-md)", fontWeight: 550, color: "var(--text-normal)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  inlineRoleIcon: { marginLeft: 4 },
  leadingRoleIcon: { marginRight: 4 },
  usernameShadow: { textShadow: "var(--nameplate-text-shadow)" },
};
