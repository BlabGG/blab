import { useState, useRef, useEffect } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import type { Permissions } from "../../stores/serverStore";

interface Props {
  serverName: string;
  permissions: Permissions;
  onServerSettings: () => void;
  onEmojisSettings: () => void;
  onRolesSettings: () => void;
  onCreateCategory: () => void;
  onCreateChannel: () => void;
}

export default function ServerMenu({
  serverName,
  permissions,
  onServerSettings,
  onEmojisSettings,
  onRolesSettings,
  onCreateCategory,
  onCreateChannel,
}: Props) {
  const [show, setShow] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setShow(false);
      }
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  return (
    <div style={styles.brand} ref={ref}>
      <button
        className="ui-list-item"
        onClick={() => setShow((v) => !v)}
        style={styles.brandBtn}
      >
        <h1 style={styles.logo}>{serverName}</h1>
        <ChevronDownIcon style={{
          width: 16, height: 16, color: "var(--text-secondary)",
          transition: "transform var(--motion-fast) var(--ease-standard)",
          transform: show ? "rotate(180deg)" : "rotate(0deg)",
        }} />
      </button>
      {show && (
        <div style={styles.menu}>
          {permissions.manageServerSettings && (
            <button className="ui-list-item" onClick={() => { setShow(false); onServerSettings(); }} style={styles.menuItem}>
              Server Settings
            </button>
          )}
          {permissions.manageRoles && (
            <button className="ui-list-item" onClick={() => { setShow(false); onRolesSettings(); }} style={styles.menuItem}>
              Roles
            </button>
          )}
          {permissions.manageEmojis && (
            <button className="ui-list-item" onClick={() => { setShow(false); onEmojisSettings(); }} style={styles.menuItem}>
              Emojis
            </button>
          )}
          {permissions.manageChannels && (
            <button className="ui-list-item" onClick={() => { setShow(false); onCreateCategory(); }} style={styles.menuItem}>
              Create Category
            </button>
          )}
          {permissions.manageChannels && (
            <button className="ui-list-item" onClick={() => { setShow(false); onCreateChannel(); }} style={styles.menuItem}>
              Create Channel
            </button>
          )}
        </div>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  brand: { height: "var(--panel-header-height)", padding: 0, borderBottom: "1px solid var(--border)", position: "relative", display: "flex", alignItems: "center" },
  brandBtn: { display: "flex", alignItems: "center", justifyContent: "space-between", background: "transparent", border: "none", minHeight: "var(--panel-header-height)", padding: "0 var(--space-4)", borderRadius: 0, cursor: "pointer", width: "100%" },
  logo: { fontSize: "var(--font-size-lg)", fontWeight: 650, color: "var(--text-strong)", margin: 0, lineHeight: "var(--line-height-tight)" },
  menu: { position: "absolute", top: "calc(100% + var(--space-1))", left: "var(--space-2)", right: "var(--space-2)", background: "var(--surface-overlay)", border: "1px solid var(--border-strong)", borderRadius: "var(--radius-sm)", overflow: "hidden", zIndex: 10, boxShadow: "var(--shadow-2)" },
  menuItem: { width: "100%", padding: "10px var(--space-3)", fontSize: "var(--font-size-md)", color: "var(--text-normal)", background: "transparent", border: "none", cursor: "pointer", textAlign: "left" },
};
