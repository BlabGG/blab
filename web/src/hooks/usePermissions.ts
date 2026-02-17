import { useMemo } from "react";
import type { User, Role } from "../types";

export interface Permissions {
  manageChannels: boolean;
  manageServerSettings: boolean;
  manageRoles: boolean;
  manageMessages: boolean;
  isSuperAdmin: boolean;
}

export function usePermissions(user: User, roles: Role[]): Permissions {
  return useMemo(() => {
    const userRoleIds = new Set((user.roles ?? []).map((r) => r.id));
    const userRoles = roles.filter((r) => userRoleIds.has(r.id));

    const manageChannels = userRoles.some((r) => r.permissions.manageChannels);
    const manageServerSettings = userRoles.some((r) => r.permissions.manageServerSettings);
    const manageRoles = userRoles.some((r) => r.permissions.manageRoles);
    const manageMessages = userRoles.some((r) => r.permissions.manageMessages);
    const isSuperAdmin = userRoles.some((r) => r.isSystem && !r.isEveryone);

    return { manageChannels, manageServerSettings, manageRoles, manageMessages, isSuperAdmin };
  }, [user.roles, roles]);
}
