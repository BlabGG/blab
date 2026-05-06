import type { User } from "../../types";
import { getUserDisplayRole } from "../../utils/roleDisplay";
import Avatar from "../shared/Avatar";
import RoleIcon from "../shared/RoleIcon";
import { useServerStore } from "../../stores/serverStore";

interface Props {
  user: User;
  onAvatarClick: () => void;
  onSettingsClick: () => void;
  onLogout: () => void;
}

export default function UserPanel({ user, onAvatarClick, onSettingsClick, onLogout }: Props) {
  const userDisplay = getUserDisplayRole(user);
  const emojis = useServerStore((s) => s.emojis);

  return (
    <div style={styles.panel}>
      <button onClick={onAvatarClick} style={styles.avatarBtn} title="Change avatar" aria-label="Change avatar">
        <Avatar user={user} size={32} decorative />
      </button>
      <button
        onClick={onSettingsClick}
        style={{ ...styles.usernameBtn, ...(userDisplay.color ? { color: userDisplay.color } : {}) }}
        title="User Settings"
      >
        {userDisplay.icon && (
          <RoleIcon
            icon={userDisplay.icon}
            emojis={emojis}
            size={14}
            style={styles.leadingRoleIcon}
          />
        )}
        {user.username}
      </button>
      <button onClick={onLogout} style={styles.logoutBtn}>Logout</button>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  panel: { display: "flex", alignItems: "center", gap: "var(--space-3)", padding: "10px 14px", background: "var(--surface-1)", boxShadow: "var(--user-panel-divider)" },
  avatarBtn: { background: "none", border: "none", padding: 0, cursor: "pointer", borderRadius: "50%", flexShrink: 0 },
  usernameBtn: { flex: 1, fontSize: "var(--font-size-md)", fontWeight: 600, color: "var(--text-normal)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", background: "none", border: "none", textAlign: "left", cursor: "pointer", padding: 0 },
  leadingRoleIcon: { marginRight: 4 },
  logoutBtn: { background: "var(--surface-3)", color: "var(--text-muted)", border: "1px solid var(--border-strong)", padding: "5px 10px", fontSize: "var(--font-size-xs)", fontWeight: 600, flexShrink: 0 },
};
