import type { Emoji } from "../types";
import { parseCustomEmojiToken } from "./customEmoji";

export type ResolvedRoleIcon =
  | { type: "custom"; value: string; name: string; imageUrl: string }
  | { type: "text"; value: string };

export function resolveRoleIcon(
  icon: string | null | undefined,
  emojis: readonly Emoji[] = [],
): ResolvedRoleIcon | null {
  const value = icon?.trim();
  if (!value) return null;

  const name = parseCustomEmojiToken(value);
  if (name) {
    const customEmoji = emojis.find((emoji) => emoji.name === name);
    if (customEmoji) {
      return {
        type: "custom",
        value,
        name,
        imageUrl: customEmoji.imageUrl,
      };
    }
  }

  return { type: "text", value };
}
