import { useState, useEffect, useCallback } from "react";
import type { Role, RolePermissions, User } from "../types";
import {
  listRoles, createRole, updateRole, deleteRole,
  listRoleMembers, addRoleMember, removeRoleMember, listUsers,
} from "../api/client";
import { ArrowLeftIcon, ShieldCheckIcon } from "@heroicons/react/24/outline";
import RoomHeader from "./RoomHeader";
import { logError } from "../utils/logger";

interface Props {
  onClose: () => void;
}

const defaultPerms: RolePermissions = {
  manageChannels: false,
  manageServerSettings: false,
  manageRoles: false,
  manageMessages: false,
};

export default function RolesSettingsPanel({ onClose }: Props) {
  const [roles, setRoles] = useState<Role[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [members, setMembers] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // Edit state
  const [name, setName] = useState("");
  const [color, setColor] = useState("");
  const [icon, setIcon] = useState("");
  const [displaySeparately, setDisplaySeparately] = useState(false);
  const [mentionable, setMentionable] = useState(false);
  const [perms, setPerms] = useState<RolePermissions>(defaultPerms);

  const fetchRoles = useCallback(async () => {
    try {
      const data = await listRoles();
      setRoles(data ?? []);
    } catch (e) {
      logError("RolesSettings.listRoles", e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRoles();
    listUsers().then(setUsers).catch((e) => logError("RolesSettings.listUsers", e));
  }, [fetchRoles]);

  const selected = roles.find((r) => r.id === selectedId) ?? null;

  const loadRole = useCallback(async (role: Role) => {
    setSelectedId(role.id);
    setName(role.name);
    setColor(role.color);
    setIcon(role.icon);
    setDisplaySeparately(role.displaySeparately);
    setMentionable(role.mentionable);
    setPerms(role.permissions);
    setError("");
    if (!role.isEveryone) {
      try {
        const m = await listRoleMembers(role.id);
        setMembers(m);
      } catch (e) {
        logError("RolesSettings.listMembers", e);
        setMembers([]);
      }
    } else {
      setMembers([]);
    }
  }, []);

  const handleSave = async () => {
    if (!selectedId || !name.trim()) return;
    setSaving(true);
    setError("");
    try {
      const updated = await updateRole(selectedId, {
        name: name.trim(),
        color,
        icon,
        displaySeparately,
        mentionable,
        permissions: perms,
      });
      setRoles((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
    } catch {
      setError("Failed to save role");
    } finally {
      setSaving(false);
    }
  };

  const handleCreate = async () => {
    setError("");
    try {
      const role = await createRole({
        name: "New Role",
        position: roles.length,
      });
      setRoles((prev) => [...prev, role]);
      loadRole(role);
    } catch {
      setError("Failed to create role");
    }
  };

  const handleDelete = async () => {
    if (!selectedId || !selected) return;
    if (selected.isSystem) return;
    setError("");
    try {
      await deleteRole(selectedId);
      setRoles((prev) => prev.filter((r) => r.id !== selectedId));
      setSelectedId(null);
    } catch {
      setError("Failed to delete role");
    }
  };

  const handleAddMember = async (userId: string) => {
    if (!selectedId) return;
    try {
      await addRoleMember(selectedId, userId);
      setMembers((prev) => [...prev, userId]);
    } catch (e) {
      logError("RolesSettings.addMember", e);
    }
  };

  const handleRemoveMember = async (userId: string) => {
    if (!selectedId) return;
    try {
      await removeRoleMember(selectedId, userId);
      setMembers((prev) => prev.filter((id) => id !== userId));
    } catch (e) {
      logError("RolesSettings.removeMember", e);
    }
  };

  const nonMembers = users.filter((u) => !members.includes(u.id));

  return (
    <div style={styles.container}>
      <RoomHeader style={{ gap: 12 }}>
        <button onClick={onClose} style={styles.backBtn} aria-label="Back">
          <ArrowLeftIcon style={{ width: 18, height: 18 }} />
        </button>
        <h2 style={styles.headerTitle}>
          <ShieldCheckIcon style={{ width: 15, height: 15 }} />
          {" "}Roles
        </h2>
      </RoomHeader>
      {loading ? (
        <div style={styles.loading}>Loading...</div>
      ) : (
        <div style={styles.body}>
          {/* Left panel: role list */}
          <div style={styles.leftPanel}>
            <button onClick={handleCreate} style={styles.createBtn}>
              + Create Role
            </button>
            {roles
              .sort((a, b) => a.position - b.position)
              .map((role) => (
                <button
                  key={role.id}
                  className="ui-list-item"
                  onClick={() => loadRole(role)}
                  style={{
                    ...styles.roleItem,
                    background: role.id === selectedId ? "var(--surface-3)" : "transparent",
                  }}
                >
                  {role.color && (
                    <span style={{ ...styles.colorDot, background: role.color }} />
                  )}
                  <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" as const }}>
                    {role.icon ? `${role.icon} ` : ""}{role.name}
                  </span>
                  {role.isSystem && <span style={styles.systemBadge}>System</span>}
                </button>
              ))}
          </div>

          {/* Right panel: role editor */}
          <div style={styles.rightPanel}>
            {selected ? (
              <>
                <div style={styles.fieldGroup}>
                  <label style={styles.label}>Name</label>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={64}
                    style={styles.input}
                  />
                </div>

                <div style={styles.fieldGroup}>
                  <label style={styles.label}>Color</label>
                  <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <input
                      type="color"
                      value={color || "#888888"}
                      onChange={(e) => setColor(e.target.value)}
                      style={styles.colorPicker}
                    />
                    <input
                      value={color}
                      onChange={(e) => setColor(e.target.value)}
                      placeholder="#e74c3c"
                      style={{ ...styles.input, flex: 1 }}
                    />
                    {color && (
                      <button onClick={() => setColor("")} style={styles.clearBtn}>Clear</button>
                    )}
                  </div>
                </div>

                <div style={styles.fieldGroup}>
                  <label style={styles.label}>Icon (emoji)</label>
                  <input
                    value={icon}
                    onChange={(e) => setIcon(e.target.value)}
                    placeholder="e.g. ⭐"
                    maxLength={4}
                    style={{ ...styles.input, width: 120 }}
                  />
                </div>

                <div style={styles.section}>
                  <div style={styles.toggleRow}>
                    <label style={styles.toggleLabel}>Display separately in member list</label>
                    <input
                      type="checkbox"
                      checked={displaySeparately}
                      onChange={(e) => setDisplaySeparately(e.target.checked)}
                    />
                  </div>
                  <div style={styles.toggleRow}>
                    <label style={styles.toggleLabel}>Allow anyone to @mention this role</label>
                    <input
                      type="checkbox"
                      checked={mentionable}
                      onChange={(e) => setMentionable(e.target.checked)}
                    />
                  </div>
                </div>

                <div style={styles.section}>
                  <label style={styles.label}>Permissions</label>
                  {(
                    [
                      ["manageChannels", "Manage Channels"],
                      ["manageServerSettings", "Manage Server Settings"],
                      ["manageRoles", "Manage Roles"],
                      ["manageMessages", "Manage Messages"],
                    ] as const
                  ).map(([key, label]) => (
                    <div key={key} style={styles.toggleRow}>
                      <label style={styles.toggleLabel}>{label}</label>
                      <input
                        type="checkbox"
                        checked={perms[key]}
                        onChange={(e) =>
                          setPerms((prev) => ({ ...prev, [key]: e.target.checked }))
                        }
                      />
                    </div>
                  ))}
                </div>

                {selected.isEveryone ? (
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
                        style={{ ...styles.input, width: "100%", marginTop: 8 }}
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
                  {!selected.isSystem && (
                    <button onClick={handleDelete} style={styles.deleteBtn}>
                      Delete Role
                    </button>
                  )}
                </div>
              </>
            ) : (
              <div style={styles.emptyState}>
                <p style={{ color: "var(--text-muted)" }}>Select a role to edit</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    flex: 1,
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
  },
  backBtn: {
    background: "var(--surface-2)",
    color: "var(--text-normal)",
    border: "1px solid var(--border-strong)",
    borderRadius: "var(--radius-sm)",
    width: 32,
    height: 32,
    padding: 0,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    cursor: "pointer",
  },
  headerTitle: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    fontSize: 17,
    fontWeight: 650,
    color: "var(--text-strong)",
    lineHeight: 1,
  },
  body: {
    display: "flex",
    flex: 1,
    overflow: "hidden",
  },
  leftPanel: {
    width: 200,
    borderRight: "1px solid var(--border)",
    padding: 8,
    overflowY: "auto",
    display: "flex",
    flexDirection: "column",
    gap: 2,
    flexShrink: 0,
  },
  rightPanel: {
    flex: 1,
    padding: 20,
    overflowY: "auto",
  },
  createBtn: {
    width: "100%",
    padding: "8px 12px",
    background: "var(--accent)",
    color: "white",
    border: "none",
    borderRadius: "var(--radius-sm)",
    fontSize: 13,
    fontWeight: 650,
    cursor: "pointer",
    marginBottom: 4,
  },
  roleItem: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    width: "100%",
    padding: "8px 10px",
    border: "none",
    borderRadius: "var(--radius-sm)",
    cursor: "pointer",
    fontSize: 13,
    fontWeight: 550,
    color: "var(--text-normal)",
    textAlign: "left" as const,
  },
  colorDot: {
    width: 12,
    height: 12,
    borderRadius: "50%",
    flexShrink: 0,
  },
  systemBadge: {
    fontSize: 10,
    fontWeight: 700,
    padding: "2px 5px",
    borderRadius: 3,
    background: "var(--surface-3)",
    color: "var(--text-muted)",
    textTransform: "uppercase" as const,
  },
  fieldGroup: {
    marginBottom: 16,
  },
  section: {
    marginBottom: 16,
    paddingTop: 8,
    borderTop: "1px solid var(--border)",
  },
  label: {
    display: "block",
    fontSize: 12,
    fontWeight: 700,
    textTransform: "uppercase" as const,
    letterSpacing: "0.06em",
    color: "var(--text-muted)",
    marginBottom: 6,
  },
  input: {
    display: "block",
    width: "100%",
    padding: "8px 12px",
    fontSize: 14,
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
    borderRadius: 4,
    cursor: "pointer",
    flexShrink: 0,
  },
  clearBtn: {
    background: "var(--surface-3)",
    color: "var(--text-muted)",
    border: "1px solid var(--border)",
    padding: "6px 10px",
    fontSize: 12,
    fontWeight: 600,
    borderRadius: "var(--radius-sm)",
    cursor: "pointer",
    flexShrink: 0,
  },
  toggleRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "6px 0",
  },
  toggleLabel: {
    fontSize: 14,
    color: "var(--text-normal)",
  },
  actions: {
    display: "flex",
    gap: 8,
    marginTop: 8,
    paddingTop: 16,
    borderTop: "1px solid var(--border)",
  },
  saveBtn: {
    background: "var(--accent)",
    color: "white",
    padding: "9px 24px",
    fontSize: 14,
    fontWeight: 650,
    borderRadius: "var(--radius-sm)",
    border: "none",
    cursor: "pointer",
  },
  deleteBtn: {
    background: "transparent",
    color: "var(--danger)",
    padding: "9px 18px",
    fontSize: 14,
    fontWeight: 650,
    borderRadius: "var(--radius-sm)",
    border: "1px solid var(--danger)",
    cursor: "pointer",
    marginLeft: "auto",
  },
  error: {
    color: "var(--danger)",
    fontSize: 13,
    marginTop: 8,
  },
  loading: {
    padding: 40,
    color: "var(--text-muted)",
    textAlign: "center",
  },
  emptyState: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    height: "100%",
    minHeight: 200,
  },
  membersList: {
    display: "flex",
    flexDirection: "column",
    gap: 4,
    marginTop: 8,
    maxHeight: 200,
    overflowY: "auto",
  },
  memberItem: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "6px 8px",
    borderRadius: "var(--radius-sm)",
    background: "var(--surface-0)",
    fontSize: 13,
    color: "var(--text-normal)",
  },
  removeMemberBtn: {
    background: "none",
    border: "none",
    color: "var(--text-muted)",
    cursor: "pointer",
    fontSize: 18,
    padding: "0 4px",
    lineHeight: 1,
  },
  everyoneBanner: {
    fontSize: 13,
    color: "var(--text-muted)",
    background: "var(--surface-0)",
    border: "1px solid var(--border)",
    borderRadius: "var(--radius-sm)",
    padding: "10px 14px",
    margin: 0,
  },
};
