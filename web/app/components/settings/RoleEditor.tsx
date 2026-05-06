import { useState, useEffect, useCallback } from "react";
import type { Emoji, Role, RolePermissions, User } from "../../types";
import type { ScopedApi } from "../../services/api/client";
import { logError } from "../../utils/logger";
import { fieldLabel, primaryButton, secondaryButton } from "../../styles/shared";
import RoleIcon from "../shared/RoleIcon";

interface Props {
  role: Role;
  api: ScopedApi;
  users: User[];
  emojis: Emoji[];
  onUpdated: (role: Role) => void;
  onDeleted: () => void;
}

const defaultPerms: RolePermissions = {
  manageChannels: false,
  manageServerSettings: false,
  manageRoles: false,
  manageMessages: false,
  manageEmojis: false,
};

const permissionLabels = [
  ["manageChannels", "Manage Channels"],
  ["manageServerSettings", "Manage Server Settings"],
  ["manageRoles", "Manage Roles"],
  ["manageMessages", "Manage Messages"],
  ["manageEmojis", "Manage Emojis"],
] as const;

export default function RoleEditor({ role, api, users, emojis, onUpdated, onDeleted }: Props) {
  const [name, setName] = useState(role.name);
  const [color, setColor] = useState(role.color);
  const [icon, setIcon] = useState(role.icon);
  const [displaySeparately, setDisplaySeparately] = useState(role.displaySeparately);
  const [mentionable, setMentionable] = useState(role.mentionable);
  const [perms, setPerms] = useState<RolePermissions>(role.permissions ?? defaultPerms);
  const [members, setMembers] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // Reset edit state and fetch members when role changes
  useEffect(() => {
    setName(role.name);
    setColor(role.color);
    setIcon(role.icon);
    setDisplaySeparately(role.displaySeparately);
    setMentionable(role.mentionable);
    setPerms(role.permissions ?? defaultPerms);
    setError("");

    if (!role.isEveryone) {
      api.listRoleMembers(role.id).then(setMembers).catch((e) => {
        logError("RoleEditor.listMembers", e);
        setMembers([]);
      });
    } else {
      setMembers([]);
    }
  }, [role.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSave = async () => {
    if (!name.trim()) return;
    setSaving(true);
    setError("");
    try {
      const updated = await api.updateRole(role.id, {
        name: name.trim(),
        color,
        icon: icon.trim(),
        displaySeparately,
        mentionable,
        permissions: perms,
      });
      onUpdated(updated);
    } catch {
      setError("Failed to save role");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (role.isSystem) return;
    setError("");
    try {
      await api.deleteRole(role.id);
      onDeleted();
    } catch {
      setError("Failed to delete role");
    }
  };

  const handleAddMember = useCallback(async (userId: string) => {
    try {
      await api.addRoleMember(role.id, userId);
      setMembers((prev) => [...prev, userId]);
    } catch (e) {
      logError("RoleEditor.addMember", e);
    }
  }, [api, role.id]);

  const handleRemoveMember = useCallback(async (userId: string) => {
    try {
      await api.removeRoleMember(role.id, userId);
      setMembers((prev) => prev.filter((id) => id !== userId));
    } catch (e) {
      logError("RoleEditor.removeMember", e);
    }
  }, [api, role.id]);

  const nonMembers = users.filter((u) => !members.includes(u.id));

  return (
    <div style={styles.panel}>
      <div style={styles.fieldGroup}>
        <label style={styles.label}>Name</label>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={64}
          aria-label="Role name"
          style={styles.input}
        />
      </div>

      <div style={styles.fieldGroup}>
        <label style={styles.label}>Color</label>
        <div style={{ display: "flex", gap: "var(--space-2)", alignItems: "center" }}>
          <input
            type="color"
            value={color || "#888888"}
            onChange={(e) => setColor(e.target.value)}
            aria-label="Role color picker"
            style={styles.colorPicker}
          />
          <input
            value={color}
            onChange={(e) => setColor(e.target.value)}
            placeholder="#e74c3c"
            aria-label="Role color"
            style={{ ...styles.input, flex: 1 }}
          />
          {color && (
            <button onClick={() => setColor("")} style={styles.clearBtn}>Clear</button>
          )}
        </div>
      </div>

      <div style={styles.fieldGroup}>
        <label style={styles.label}>Icon (emoji)</label>
        <div style={styles.iconRow}>
          <input
            value={icon}
            onChange={(e) => setIcon(e.target.value)}
            placeholder="e.g. ⭐ or :blobwave:"
            maxLength={34}
            aria-label="Role icon"
            style={{ ...styles.input, flex: 1 }}
          />
          {icon.trim() && (
            <span style={styles.iconPreview}>
              <RoleIcon icon={icon} emojis={emojis} size={24} />
            </span>
          )}
          {icon && (
            <button onClick={() => setIcon("")} style={styles.clearBtn}>Clear</button>
          )}
        </div>
      </div>

      <div style={styles.section}>
        <div style={styles.toggleRow}>
          <label style={styles.toggleLabel}>Display separately in member list</label>
          <input
            type="checkbox"
            checked={displaySeparately}
            onChange={(e) => setDisplaySeparately(e.target.checked)}
            aria-label="Display separately in member list"
          />
        </div>
        <div style={styles.toggleRow}>
          <label style={styles.toggleLabel}>Allow anyone to @mention this role</label>
          <input
            type="checkbox"
            checked={mentionable}
            onChange={(e) => setMentionable(e.target.checked)}
            aria-label="Allow anyone to mention this role"
          />
        </div>
      </div>

      <div style={styles.section}>
        <label style={styles.label}>Permissions</label>
        {permissionLabels.map(([key, label]) => (
          <div key={key} style={styles.toggleRow}>
            <label style={styles.toggleLabel}>{label}</label>
            <input
              type="checkbox"
              checked={perms[key]}
              aria-label={label}
              onChange={(e) =>
                setPerms((prev) => ({ ...prev, [key]: e.target.checked }))
              }
            />
          </div>
        ))}
      </div>

      {role.isEveryone ? (
        <div style={styles.section}>
          <p style={styles.everyoneBanner}>
            This role applies to all server members. Manage permissions above to set defaults for everyone.
          </p>
        </div>
      ) : (
        <div style={styles.section}>
          <label style={styles.label}>Members ({members.length})</label>
          <div style={styles.membersList}>
            {members.map((uid) => {
              const user = users.find((u) => u.id === uid);
              return (
                <div key={uid} style={styles.memberItem}>
                  <span style={{ flex: 1 }}>{user?.username ?? uid}</span>
                  <button
                    onClick={() => handleRemoveMember(uid)}
                    style={styles.removeMemberBtn}
                    aria-label={`Remove ${user?.username ?? uid} from role`}
                  >
                    &times;
                  </button>
                </div>
              );
            })}
          </div>
          {nonMembers.length > 0 && (
            <select
              onChange={(e) => {
                if (e.target.value) {
                  handleAddMember(e.target.value);
                  e.target.value = "";
                }
              }}
              style={{ ...styles.input, width: "100%", marginTop: "var(--space-2)" }}
              aria-label="Add role member"
            >
              <option value="">Add member...</option>
              {nonMembers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.username}
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      {error && <p style={styles.error}>{error}</p>}

      <div style={styles.actions}>
        <button
          onClick={handleSave}
          disabled={saving || !name.trim()}
          style={styles.saveBtn}
        >
          {saving ? "Saving..." : "Save Changes"}
        </button>
        {!role.isSystem && (
          <button onClick={handleDelete} style={styles.deleteBtn}>
            Delete Role
          </button>
        )}
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  panel: {
    flex: 1,
    padding: "var(--space-5)",
    overflowY: "auto",
  },
  fieldGroup: {
    marginBottom: "var(--space-4)",
  },
  section: {
    marginBottom: "var(--space-4)",
    paddingTop: "var(--space-2)",
    borderTop: "1px solid var(--border)",
  },
  label: { ...fieldLabel, marginBottom: 6 },
  input: {
    display: "block",
    width: "100%",
    padding: "8px 12px",
    fontSize: "var(--font-size-md)",
    background: "var(--surface-0)",
    border: "1px solid var(--border)",
    borderRadius: "var(--radius-sm)",
    color: "var(--text-normal)",
    boxSizing: "border-box" as const,
  },
  colorPicker: {
    width: 36,
    height: 36,
    padding: 0,
    border: "1px solid var(--border)",
    borderRadius: "var(--radius-sm)",
    cursor: "pointer",
    flexShrink: 0,
  },
  iconRow: {
    display: "flex",
    alignItems: "center",
    gap: "var(--space-2)",
  },
  iconPreview: {
    width: 36,
    height: 36,
    border: "1px solid var(--border)",
    borderRadius: "var(--radius-sm)",
    background: "var(--surface-0)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  clearBtn: { ...secondaryButton, padding: "6px 10px", fontSize: "var(--font-size-xs)", flexShrink: 0 },
  toggleRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "6px 0",
  },
  toggleLabel: {
    fontSize: "var(--font-size-md)",
    color: "var(--text-normal)",
  },
  actions: {
    display: "flex",
    gap: "var(--space-2)",
    marginTop: "var(--space-2)",
    paddingTop: "var(--space-4)",
    borderTop: "1px solid var(--border)",
  },
  saveBtn: { ...primaryButton, padding: "9px 24px" },
  deleteBtn: {
    background: "transparent",
    color: "var(--danger)",
    padding: "9px 18px",
    fontSize: "var(--font-size-md)",
    fontWeight: 650,
    borderRadius: "var(--radius-sm)",
    border: "1px solid var(--danger)",
    cursor: "pointer",
    marginLeft: "auto",
  },
  error: {
    color: "var(--danger)",
    fontSize: "var(--font-size-sm)",
    marginTop: "var(--space-2)",
  },
  membersList: {
    display: "flex",
    flexDirection: "column",
    gap: "var(--space-1)",
    marginTop: "var(--space-2)",
    maxHeight: 200,
    overflowY: "auto",
  },
  memberItem: {
    display: "flex",
    alignItems: "center",
    gap: "var(--space-2)",
    padding: "6px 8px",
    borderRadius: "var(--radius-sm)",
    background: "var(--surface-0)",
    fontSize: "var(--font-size-sm)",
    color: "var(--text-normal)",
  },
  removeMemberBtn: {
    background: "none",
    border: "none",
    color: "var(--text-muted)",
    cursor: "pointer",
    fontSize: "var(--font-size-xl)",
    padding: "0 4px",
    lineHeight: 1,
  },
  everyoneBanner: {
    fontSize: "var(--font-size-sm)",
    color: "var(--text-muted)",
    background: "var(--surface-0)",
    border: "1px solid var(--border)",
    borderRadius: "var(--radius-sm)",
    padding: "10px 14px",
    margin: 0,
  },
};
