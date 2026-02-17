import { renderHook } from "@testing-library/react";
import { usePermissions } from "./usePermissions";
import type { User, Role } from "../types";

function makeRole(overrides: Partial<Role> = {}): Role {
  return {
    id: "role_1",
    name: "Test Role",
    color: "",
    icon: "",
    position: 0,
    displaySeparately: false,
    mentionable: false,
    isSystem: false,
    isEveryone: false,
    permissions: {
      manageChannels: false,
      manageServerSettings: false,
      manageRoles: false,
      manageMessages: false,
    },
    createdAt: "",
    ...overrides,
  };
}

function makeUser(roleIds: string[] = []): User {
  return {
    id: "u1",
    username: "alice",
    createdAt: "",
    roles: roleIds.map((id) => ({ id, name: "", color: "", icon: "", position: 0 })),
  };
}

describe("usePermissions", () => {
  it("returns all false when user has no roles", () => {
    const user = makeUser();
    const { result } = renderHook(() => usePermissions(user, []));

    expect(result.current).toEqual({
      manageChannels: false,
      manageServerSettings: false,
      manageRoles: false,
      manageMessages: false,
      isSuperAdmin: false,
    });
  });

  it("returns all false when user roles don't match available roles", () => {
    const user = makeUser(["role_99"]);
    const roles = [makeRole({ id: "role_1" })];
    const { result } = renderHook(() => usePermissions(user, roles));

    expect(result.current.manageChannels).toBe(false);
    expect(result.current.isSuperAdmin).toBe(false);
  });

  it("aggregates permissions from matched roles", () => {
    const user = makeUser(["role_1", "role_2"]);
    const roles = [
      makeRole({
        id: "role_1",
        permissions: {
          manageChannels: true,
          manageServerSettings: false,
          manageRoles: false,
          manageMessages: false,
        },
      }),
      makeRole({
        id: "role_2",
        permissions: {
          manageChannels: false,
          manageServerSettings: true,
          manageRoles: false,
          manageMessages: true,
        },
      }),
    ];
    const { result } = renderHook(() => usePermissions(user, roles));

    expect(result.current.manageChannels).toBe(true);
    expect(result.current.manageServerSettings).toBe(true);
    expect(result.current.manageRoles).toBe(false);
    expect(result.current.manageMessages).toBe(true);
    expect(result.current.isSuperAdmin).toBe(false);
  });

  it("detects isSuperAdmin from system role", () => {
    const user = makeUser(["role_sys"]);
    const roles = [makeRole({ id: "role_sys", isSystem: true })];
    const { result } = renderHook(() => usePermissions(user, roles));

    expect(result.current.isSuperAdmin).toBe(true);
  });

  it("handles user with undefined roles", () => {
    const user: User = { id: "u1", username: "alice", createdAt: "" };
    const roles = [makeRole({ id: "role_1" })];
    const { result } = renderHook(() => usePermissions(user, roles));

    expect(result.current.manageChannels).toBe(false);
    expect(result.current.isSuperAdmin).toBe(false);
  });
});
