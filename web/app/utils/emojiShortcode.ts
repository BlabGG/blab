import emojiData from "emoji-picker-react/dist/data/emojis";

const SHORTCODE_RE = /^[a-z0-9_+-]{2,64}$/;

const SHORTCODE_OVERRIDES: Record<string, string> = {
  "+1": "1f44d",
  "-1": "1f44e",
  blush: "1f60a",
  broken_heart: "1f494",
  clap: "1f44f",
  cry: "1f622",
  eyes: "1f440",
  fire: "1f525",
  grin: "1f601",
  grinning: "1f600",
  heart: "2764-fe0f",
  heart_eyes: "1f60d",
  joy: "1f602",
  laugh: "1f606",
  pray: "1f64f",
  praying: "1f64f",
  rocket: "1f680",
  smile: "1f604",
  sob: "1f62d",
  tada: "1f389",
  thumbs_down: "1f44e",
  thumbs_up: "1f44d",
  thumbsdown: "1f44e",
  thumbsup: "1f44d",
  wave: "1f44b",
  wink: "1f609",
};

interface EmojiEntry {
  n: string[];
  u: string;
}

interface ReplaceResult {
  text: string;
  cursor: number;
  replaced: boolean;
}

export interface EmojiShortcodeSuggestion {
  shortcode: string;
  emoji: string;
}

function normalizeAlias(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9+-]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function unifiedToEmoji(unified: string): string | null {
  const codePoints = unified
    .split("-")
    .map((part) => Number.parseInt(part, 16))
    .filter((part) => Number.isFinite(part));
  if (codePoints.length === 0) return null;
  return String.fromCodePoint(...codePoints);
}

function buildShortcodeMap(): Map<string, string> {
  const map = new Map<string, string>();
  for (const [key, value] of Object.entries(SHORTCODE_OVERRIDES)) {
    map.set(key, value);
  }

  const all = Object.values(emojiData.emojis).flat() as EmojiEntry[];
  const aliasCounts = new Map<string, number>();
  const byEmoji = all.map((emoji) => {
    const aliases = new Set<string>();
    for (const name of emoji.n) {
      const alias = normalizeAlias(name);
      if (alias && SHORTCODE_RE.test(alias)) aliases.add(alias);
    }
    return { emoji, aliases };
  });

  for (const { aliases } of byEmoji) {
    for (const alias of aliases) {
      aliasCounts.set(alias, (aliasCounts.get(alias) ?? 0) + 1);
    }
  }

  for (const { emoji, aliases } of byEmoji) {
    const canonical = normalizeAlias(emoji.n[emoji.n.length - 1] ?? "");
    if (canonical && !map.has(canonical)) {
      map.set(canonical, emoji.u);
    }
    for (const alias of aliases) {
      if (alias === canonical) continue;
      if ((aliasCounts.get(alias) ?? 0) !== 1) continue;
      if (!map.has(alias)) {
        map.set(alias, emoji.u);
      }
    }
  }

  return map;
}

const SHORTCODE_TO_UNIFIED = buildShortcodeMap();
const SHORTCODE_SUGGESTIONS: EmojiShortcodeSuggestion[] = Array.from(SHORTCODE_TO_UNIFIED.entries())
  .map(([shortcode, unified]) => ({ shortcode, emoji: unifiedToEmoji(unified) }))
  .filter((item): item is EmojiShortcodeSuggestion => item.emoji !== null)
  .sort((a, b) => a.shortcode.localeCompare(b.shortcode));

export function emojiForShortcode(shortcode: string): string | null {
  const normalized = normalizeAlias(shortcode);
  if (!normalized || !SHORTCODE_RE.test(normalized)) return null;
  const unified = SHORTCODE_TO_UNIFIED.get(normalized);
  if (!unified) return null;
  return unifiedToEmoji(unified);
}

export function getEmojiShortcodeSuggestions(
  query: string,
  limit = 20,
): EmojiShortcodeSuggestion[] {
  const normalized = normalizeAlias(query);
  const max = Math.max(1, limit);
  if (!normalized) {
    return SHORTCODE_SUGGESTIONS.slice(0, max);
  }
  return SHORTCODE_SUGGESTIONS
    .filter((item) => item.shortcode.startsWith(normalized))
    .slice(0, max);
}

export function replaceEmojiShortcodeNearCursor(
  text: string,
  cursor: number,
  customEmojiNames: ReadonlySet<string> = new Set(),
): ReplaceResult {
  if (cursor < 2 || cursor > text.length || text[cursor - 1] !== ":") {
    return { text, cursor, replaced: false };
  }

  const openColon = text.lastIndexOf(":", cursor - 2);
  if (openColon < 0) {
    return { text, cursor, replaced: false };
  }

  const rawShortcode = text.slice(openColon + 1, cursor - 1);
  const shortcode = normalizeAlias(rawShortcode);
  if (!shortcode || !SHORTCODE_RE.test(shortcode)) {
    return { text, cursor, replaced: false };
  }

  if (customEmojiNames.has(shortcode)) {
    return { text, cursor, replaced: false };
  }

  const emoji = emojiForShortcode(shortcode);
  if (!emoji) {
    return { text, cursor, replaced: false };
  }

  const nextText = text.slice(0, openColon) + emoji + text.slice(cursor);
  return { text: nextText, cursor: openColon + emoji.length, replaced: true };
}
