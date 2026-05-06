import type { Emoji, Role } from "../../types";
import { primaryButton } from "../../styles/shared";
import RoleIcon from "../shared/RoleIcon";

interface Props {
  roles: Role[];
  emojis: Emoji[];
  selectedId: string | null;
  onSelect: (role: Role) => void;
  onCreate: () => void;
}

export default function RoleList({ roles, emojis, selectedId, onSelect, onCreate }: Props) {
  return (
    <div style={styles.panel}>
      <button onClick={onCreate} style={styles.createBtn}>
        + Create Role
      </button>
      {roles
        .sort((a, b) => a.position - b.position)
        .map((role) => (
          <button
            key={role.id}
            className="ui-list-item"
            onClick={() => onSelect(role)}
            style={{
              ...styles.roleItem,
              background: role.id === selectedId ? "var(--surface-3)" : "transparent",
            }}
          >
            {role.color && (
              <span style={{ ...styles.colorDot, background: role.color }} />
            )}
            {role.icon && <RoleIcon icon={role.icon} emojis={emojis} size={16} />}
            <span style={styles.roleName}>{role.name}</span>
            {role.isSystem && <span style={styles.systemBadge}>System</span>}
          </button>
        ))}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  panel: {
    width: 200,
    borderRight: "1px solid var(--border)",
    padding: "var(--space-2)",
    overflowY: "auto",
    display: "flex",
    flexDirection: "column",
    gap: "var(--space-1)",
    flexShrink: 0,
  },
  createBtn: { ...primaryButton, width: "100%", marginBottom: "var(--space-1)", padding: "8px 12px", fontSize: "var(--font-size-sm)" },
  roleItem: {
    display: "flex",
    alignItems: "center",
    gap: "var(--space-2)",
    width: "100%",
    padding: "8px 10px",
    border: "none",
    borderRadius: "var(--radius-sm)",
    cursor: "pointer",
    fontSize: "var(--font-size-sm)",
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
  roleName: { flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" as const },
  systemBadge: {
    fontSize: "var(--font-size-2xs)",
    fontWeight: 700,
    padding: "2px 5px",
    borderRadius: "var(--radius-sm)",
    background: "var(--surface-3)",
    color: "var(--text-muted)",
    textTransform: "uppercase" as const,
  },
};
