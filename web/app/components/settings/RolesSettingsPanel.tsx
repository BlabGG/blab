import { useState, useEffect, useCallback } from "react";
import type { Role } from "../../types";
import type { ScopedApi } from "../../services/api/client";
import { ArrowLeftIcon, ShieldCheckIcon } from "@heroicons/react/24/outline";
import { useServerStore } from "../../stores/serverStore";
import RoomHeader from "../shared/RoomHeader";
import { logError } from "../../utils/logger";
import { panelBackButton, panelTitle } from "../../styles/shared";
import RoleList from "./RoleList";
import RoleEditor from "./RoleEditor";

interface Props {
  onClose: () => void;
  api: ScopedApi;
}

export default function RolesSettingsPanel({ onClose, api }: Props) {
  const [roles, setRoles] = useState<Role[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const users = useServerStore((s) => s.users);
  const emojis = useServerStore((s) => s.emojis);

  const fetchRoles = useCallback(async () => {
    try {
      const data = await api.listRoles();
      setRoles(data ?? []);
    } catch (e) {
      logError("RolesSettings.listRoles", e);
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    fetchRoles();
  }, [fetchRoles]);

  const selected = roles.find((r) => r.id === selectedId) ?? null;

  const handleCreate = async () => {
    setError("");
    try {
      const role = await api.createRole({
        name: "New Role",
        position: roles.length,
      });
      setRoles((prev) => [...prev, role]);
      setSelectedId(role.id);
    } catch {
      setError("Failed to create role");
    }
  };

  return (
    <div style={styles.container}>
      <RoomHeader style={{ gap: "var(--space-3)" }}>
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
          <RoleList
            roles={roles}
            emojis={emojis}
            selectedId={selectedId}
            onSelect={(role) => setSelectedId(role.id)}
            onCreate={handleCreate}
          />
          {selected ? (
            <RoleEditor
              key={selected.id}
              role={selected}
              api={api}
              users={users}
              emojis={emojis}
              onUpdated={(updated) =>
                setRoles((prev) => prev.map((r) => (r.id === updated.id ? updated : r)))
              }
              onDeleted={() => {
                setRoles((prev) => prev.filter((r) => r.id !== selectedId));
                setSelectedId(null);
              }}
            />
          ) : (
            <div style={styles.emptyState}>
              <p style={{ color: "var(--text-muted)" }}>Select a role to edit</p>
            </div>
          )}
          {error && <p style={styles.error}>{error}</p>}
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
  backBtn: panelBackButton,
  headerTitle: panelTitle,
  body: {
    display: "flex",
    flex: 1,
    overflow: "hidden",
  },
  loading: {
    padding: "var(--space-7)",
    color: "var(--text-muted)",
    textAlign: "center",
  },
  emptyState: {
    flex: 1,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    height: "100%",
    minHeight: 200,
  },
  error: {
    color: "var(--danger)",
    fontSize: "var(--font-size-sm)",
    marginTop: "var(--space-2)",
  },
};
