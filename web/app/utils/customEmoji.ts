const CUSTOM_EMOJI_TOKEN_RE = /^:([a-z0-9_]{2,32}):$/;

export function parseCustomEmojiToken(value: string): string | null {
  const match = value.match(CUSTOM_EMOJI_TOKEN_RE);
  return match ? match[1] : null;
}

export function toCustomEmojiToken(name: string): string {
  return `:${name}:`;
}
