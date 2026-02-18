import type { User } from "../types";

export function getUserDisplayRole(user: User): { color?: string; icon?: string } {
  if (!user.roles || user.roles.length === 0) {
    return {};
  }

  // Roles are already sorted by position from the server
  const sorted = [...user.roles].sort((a, b) => a.position - b.position);

  const color = sorted.find((r) => r.color)?.color;
  const icon = sorted.find((r) => r.icon)?.icon;

  return { color, icon };
}
