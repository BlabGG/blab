import EmojiPicker, { Theme } from "emoji-picker-react";
import type { Emoji } from "../../types";
import { toCustomEmojiToken } from "../../utils/customEmoji";
import { fixedImageVariantAttrs } from "../../utils/imageVariants";

interface Props {
  emojis: Emoji[];
  onSelect: (emoji: string) => void;
}

export default function EmojiReactionPicker({ emojis, onSelect }: Props) {
  return (
    <div style={styles.panel}>
      {emojis.length > 0 && (
        <div style={styles.customSection}>
          <div style={styles.customSectionTitle}>Server Emojis</div>
          <div style={styles.customGrid}>
            {emojis.map((emoji) => (
              <button
                key={emoji.id}
                onClick={() => onSelect(toCustomEmojiToken(emoji.name))}
                style={styles.customEmojiBtn}
                title={`:${emoji.name}:`}
                aria-label={`Add reaction :${emoji.name}:`}
              >
                <img
                  {...fixedImageVariantAttrs(emoji.imageUrl, 24, [64])}
                  alt={`:${emoji.name}:`}
                  style={styles.customEmojiImage}
                  loading="lazy"
                  decoding="async"
                />
              </button>
            ))}
          </div>
        </div>
      )}
      <EmojiPicker
        theme={Theme.DARK}
        onEmojiClick={(emojiData) => onSelect(emojiData.emoji)}
        width={320}
        height={400}
      />
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  panel: {
    display: "flex",
    flexDirection: "column",
    gap: "var(--space-2)",
  },
  customSection: {
    width: 320,
    padding: "var(--space-2)",
    border: "1px solid var(--border)",
    borderRadius: "var(--radius-sm)",
    background: "var(--surface-overlay)",
  },
  customSectionTitle: {
    fontSize: "var(--font-size-xs)",
    color: "var(--text-muted)",
    fontWeight: 700,
    textTransform: "uppercase",
    marginBottom: "var(--space-1)",
    letterSpacing: "0.05em",
  },
  customGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(8, 1fr)",
    gap: "var(--space-1)",
  },
  customEmojiBtn: {
    border: "1px solid var(--border)",
    borderRadius: "var(--radius-sm)",
    background: "var(--surface-1)",
    width: 32,
    height: 32,
    padding: "var(--space-1)",
    cursor: "pointer",
  },
  customEmojiImage: {
    width: "100%",
    height: "100%",
    objectFit: "contain",
  },
};
