import { getUserDisplayRole } from "./roleDisplay";
import type { User } from "../types";

function makeUser(roles?: User["roles"]): User {
  return {
    id: "u1",
    username: "alice",
    createdAt: "2024-01-01T00:00:00Z",
    roles,
  };
}

describe("getUserDisplayRole", () => {
  it("returns empty object when user has no roles", () => {
    expect(getUserDisplayRole(makeUser())).toEqual({});
    expect(getUserDisplayRole(makeUser([]))).toEqual({});
  });

  it("returns color from the highest-position role that has one", () => {
    const result = getUserDisplayRole(
      makeUser([
        { id: "r1", name: "Admin", color: "#ff0000", icon: "", position: 0 },
        { id: "r2", name: "Mod", color: "#00ff00", icon: "", position: 1 },
      ]),
    );
    expect(result.color).toBe("#ff0000");
  });

  it("returns icon from the highest-position role that has one", () => {
    const result = getUserDisplayRole(
      makeUser([
        { id: "r1", name: "Admin", color: "", icon: "", position: 0 },
        { id: "r2", name: "VIP", color: "", icon: "crown", position: 1 },
      ]),
    );
    expect(result.icon).toBe("crown");
  });

  it("picks color and icon independently from different roles", () => {
    const result = getUserDisplayRole(
      makeUser([
        { id: "r1", name: "Admin", color: "#ff0000", icon: "", position: 0 },
        { id: "r2", name: "VIP", color: "", icon: "star", position: 1 },
      ]),
    );
    expect(result.color).toBe("#ff0000");
    expect(result.icon).toBe("star");
  });

  it("sorts roles by position regardless of input order", () => {
    const result = getUserDisplayRole(
      makeUser([
        { id: "r2", name: "Mod", color: "#00ff00", icon: "", position: 5 },
        { id: "r1", name: "Admin", color: "#ff0000", icon: "", position: 1 },
      ]),
    );
    // Position 1 comes first when sorted ascending
    expect(result.color).toBe("#ff0000");
  });
});
