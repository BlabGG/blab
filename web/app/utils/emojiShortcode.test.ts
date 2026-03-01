import { emojiForShortcode, getEmojiShortcodeSuggestions, replaceEmojiShortcodeNearCursor } from "./emojiShortcode";

describe("emojiForShortcode", () => {
  it("resolves common aliases like smile", () => {
    expect(emojiForShortcode("smile")).toBe("😄");
  });

  it("returns null for unknown aliases", () => {
    expect(emojiForShortcode("not_a_real_emoji")).toBeNull();
  });
});

describe("getEmojiShortcodeSuggestions", () => {
  it("returns matching shortcodes for a prefix query", () => {
    const suggestions = getEmojiShortcodeSuggestions("smi", 10);
    expect(suggestions.some((item) => item.shortcode === "smile" && item.emoji === "😄")).toBe(true);
  });
});

describe("replaceEmojiShortcodeNearCursor", () => {
  it("replaces a shortcode when the cursor is after the closing colon", () => {
    const original = "hello :smile:";
    const result = replaceEmojiShortcodeNearCursor(original, original.length);

    expect(result.replaced).toBe(true);
    expect(result.text).toBe("hello 😄");
    expect(result.cursor).toBe("hello 😄".length);
  });

  it("does not replace unknown shortcodes", () => {
    const original = "hello :not_a_real_emoji:";
    const result = replaceEmojiShortcodeNearCursor(original, original.length);

    expect(result.replaced).toBe(false);
    expect(result.text).toBe(original);
  });

  it("does not replace shortcodes reserved for custom emojis", () => {
    const original = "hello :smile:";
    const result = replaceEmojiShortcodeNearCursor(
      original,
      original.length,
      new Set(["smile"]),
    );

    expect(result.replaced).toBe(false);
    expect(result.text).toBe(original);
  });
});
