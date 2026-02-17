import { useState, useEffect, useCallback } from "react";
import type { Role } from "../types";
import { listRoles } from "../api/client";
import { useGlobalEvents } from "../contexts/GlobalEventsContext";
import { logError } from "../utils/logger";

export function useRoles() {
  const [roles, setRoles] = useState<Role[]>([]);
  const { addListener, reconnectCount } = useGlobalEvents();

  const fetchRoles = useCallback(async () => {
    try {
      const data = await listRoles();
      setRoles(data ?? []);
    } catch (e) {
      logError("Roles.listRoles", e);
    }
  }, []);

  useEffect(() => {
    fetchRoles();
  }, [fetchRoles, reconnectCount]);

  useEffect(() => {
    const unsubs = [
      addListener("role_created", (role) => {
        setRoles((prev) => {
          if (prev.some((r) => r.id === role.id)) return prev;
          return [...prev, role];
        });
      }),
      addListener("role_updated", (role) => {
        setRoles((prev) => prev.map((r) => (r.id === role.id ? role : r)));
      }),
      addListener("role_deleted", ({ roleId }) => {
        setRoles((prev) => prev.filter((r) => r.id !== roleId));
      }),
      addListener("roles_reordered", ({ roleIds }) => {
        setRoles((prev) => {
          const byId = new Map(prev.map((r) => [r.id, r]));
          return roleIds
            .map((id, i) => {
              const role = byId.get(id);
              return role ? { ...role, position: i } : null;
            })
            .filter((r): r is Role => r !== null);
        });
      }),
    ];
    return () => unsubs.forEach((u) => u());
  }, [addListener]);

  return { roles, setRoles, refreshRoles: fetchRoles };
}
