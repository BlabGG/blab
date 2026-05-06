import type { Emoji } from "../types";
import { resolveRoleIcon } from "./roleIcon";

const emoji: Emoji = {
  id: "emoji_1",
  name: "blobwave",
  imageUrl: "/api/files/emojis/blobwave_1/64.png",
  createdAt: "2026-01-01T00:00:00Z",
};

describe("resolveRoleIcon", () => {
  it("resolves custom emoji role icons from shortcode tokens", () => {
    expect(resolveRoleIcon(":blobwave:", [emoji])).toEqual({
      type: "custom",
      value: ":blobwave:",
      name: "blobwave",
      imageUrl: "/api/files/emojis/blobwave_1/64.png",
    });
  });

  it("falls back to text when a custom emoji token is missing", () => {
    expect(resolveRoleIcon(":missing:", [emoji])).toEqual({
      type: "text",
      value: ":missing:",
    });
  });

  it("keeps unicode role icons as text icons", () => {
    expect(resolveRoleIcon("⭐", [emoji])).toEqual({
      type: "text",
      value: "⭐",
    });
  });

  it("ignores empty role icons", () => {
    expect(resolveRoleIcon("   ", [emoji])).toBeNull();
    expect(resolveRoleIcon(undefined, [emoji])).toBeNull();
  });
});
