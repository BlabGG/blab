import { getUserDisplayRole } from "./roleDisplay";
import type { User } from "../types";

describe("getUserDisplayRole", () => {
  it("returns empty object when user has no roles", () => {
    const user: User = { id: "u1", username: "alice", createdAt: "" };
    expect(getUserDisplayRole(user)).toEqual({});
  });

  it("returns empty object when roles array is empty", () => {
    const user: User = { id: "u1", username: "alice", createdAt: "", roles: [] };
    expect(getUserDisplayRole(user)).toEqual({});
  });

  it("returns color and icon from highest-priority role (lowest position)", () => {
    const user: User = {
      id: "u1",
      username: "alice",
      createdAt: "",
      roles: [
        { id: "r2", name: "Mod", color: "#00ff00", icon: "", position: 1 },
        { id: "r1", name: "Admin", color: "#ff0000", icon: "⭐", position: 0 },
      ],
    };
    const result = getUserDisplayRole(user);
    expect(result.color).toBe("#ff0000");
    expect(result.icon).toBe("⭐");
  });

  it("falls through to lower role if top role has no color", () => {
    const user: User = {
      id: "u1",
      username: "alice",
      createdAt: "",
      roles: [
        { id: "r1", name: "Top", color: "", icon: "", position: 0 },
        { id: "r2", name: "Colored", color: "#3498db", icon: "🔵", position: 1 },
      ],
    };
    const result = getUserDisplayRole(user);
    expect(result.color).toBe("#3498db");
    expect(result.icon).toBe("🔵");
  });

  it("returns undefined for color/icon when no role has them", () => {
    const user: User = {
      id: "u1",
      username: "alice",
      createdAt: "",
      roles: [
        { id: "r1", name: "Plain", color: "", icon: "", position: 0 },
      ],
    };
    const result = getUserDisplayRole(user);
    expect(result.color).toBeUndefined();
    expect(result.icon).toBeUndefined();
  });
});
