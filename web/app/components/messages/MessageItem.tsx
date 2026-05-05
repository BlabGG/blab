import { useState, useRef, useEffect } from "react";
import type { Message, Reaction, User, Role, Room, Emoji } from "../../types";
import { FaceSmileIcon, TrashIcon } from "@heroicons/react/24/outline";
import EmojiPicker, { Theme } from "emoji-picker-react";
import MessageContent from "./MessageContent";
import Avatar from "../shared/Avatar";
import { getUserDisplayRole } from "../../utils/roleDisplay";
import { parseCustomEmojiToken, toCustomEmojiToken } from "../../utils/customEmoji";
import { fixedImageVariantAttrs } from "../../utils/imageVariants";

interface Props {
  msg: Message;
  sender?: User;
  currentUserId: string;
  showUnreadSeparator: boolean;
  users: User[];
  roles?: Role[];
  emojis?: Emoji[];
  rooms?: Room[];
  canManageMessages?: boolean;
  onToggleReaction: (messageId: string, emoji: string) => void;
  onUsernameClick: (e: React.MouseEvent, user: User) => void;
  onDeleteMessage?: (messageId: string, event: React.MouseEvent) => void;
  onSendMessage?: (user: User) => void;
  onChannelClick?: (roomId: string) => void;
}

export default function MessageItem({
  msg, sender, currentUserId, showUnreadSeparator, users,
  roles, emojis = [], rooms, canManageMessages,
  onToggleReaction, onUsernameClick, onDeleteMessage, onSendMessage, onChannelClick,
}: Props) {
  const senderDisplay = sender ? getUserDisplayRole(sender) : {};
  const canDelete = msg.userId === currentUserId || canManageMessages;
  const [pickerOpen, setPickerOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!pickerOpen) return;
    const handler = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [pickerOpen]);

  const emojiByName = new Map(emojis.map((e) => [e.name, e]));

  return (
    <div
      className={`message-wrapper${pickerOpen ? " picker-open" : ""}`}
      style={{ position: "relative" }}
    >
      {showUnreadSeparator && (
        <div style={styles.unreadSeparator}>
          <div style={styles.unreadLine} />
          <span style={styles.unreadLabel}>unread</span>
          <div style={styles.unreadLine} />
        </div>
      )}
      <div
        className="message-inner"
        style={{
          ...styles.message,
          ...(msg.mentions?.includes(currentUserId) ? styles.mentionHighlight : {}),
        }}
      >
        {sender && <Avatar user={sender} size={32} />}
        <div style={styles.messageBody}>
          <div style={styles.messageHeader}>
            <span
              style={{ ...styles.username, ...(senderDisplay.color ? { color: senderDisplay.color } : {}) }}
              onClick={(e) => {
                if (sender) onUsernameClick(e, sender);
              }}
            >
              {msg.username}{senderDisplay.icon ? ` ${senderDisplay.icon}` : ""}
            </span>
            <span style={styles.timestamp}>
              {new Date(msg.createdAt).toLocaleTimeString()}
            </span>
          </div>
          <MessageContent
            content={msg.content}
            users={users}
            roles={roles}
            emojis={emojis}
            rooms={rooms}
            currentUserId={currentUserId}
            onSendMessage={onSendMessage}
            onChannelClick={onChannelClick}
          />
          {msg.reactions && msg.reactions.length > 0 && (
            <div style={styles.reactionsRow}>
              {msg.reactions.map((r) => (
                <ReactionChip
                  key={r.emoji}
                  reaction={r}
                  active={r.userIds.includes(currentUserId)}
                  customEmoji={(() => {
                    const name = parseCustomEmojiToken(r.emoji);
                    return name ? emojiByName.get(name) : undefined;
                  })()}
                  users={users}
                  onClick={() => onToggleReaction(msg.id, r.emoji)}
                />
              ))}
            </div>
          )}
        </div>
        <div className="message-hover-actions" style={styles.hoverActions}>
            <button
              className="msg-action-btn"
              style={styles.actionBtn}
              onClick={() => setPickerOpen((v) => !v)}
              aria-label="Add reaction"
            >
              <FaceSmileIcon style={{ width: 16, height: 16 }} />
            </button>
            {canDelete && onDeleteMessage && (
              <button
                className="msg-action-btn msg-action-btn--danger"
                style={styles.actionBtn}
                onClick={(e) => onDeleteMessage(msg.id, e)}
                aria-label="Delete message"
              >
                <TrashIcon style={{ width: 16, height: 16 }} />
              </button>
            )}
        </div>
      </div>
      {pickerOpen && (
        <div ref={pickerRef} className="message-emoji-picker" style={styles.pickerWrap}>
          <div style={styles.pickerPanel}>
            {emojis.length > 0 && (
              <div style={styles.customSection}>
                <div style={styles.customSectionTitle}>Server Emojis</div>
                <div style={styles.customGrid}>
                  {emojis.map((emoji) => (
                    <button
                      key={emoji.id}
                      onClick={() => {
                        onToggleReaction(msg.id, toCustomEmojiToken(emoji.name));
                        setPickerOpen(false);
                      }}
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
              onEmojiClick={(emojiData) => {
                onToggleReaction(msg.id, emojiData.emoji);
                setPickerOpen(false);
              }}
              width={320}
              height={400}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function ReactionChip({ reaction, active, customEmoji, users, onClick }: {
  reaction: Reaction;
  active: boolean;
  customEmoji?: Emoji;
  users: User[];
  onClick: () => void;
}) {
  const [showTooltip, setShowTooltip] = useState(false);
  const names = reaction.userIds
    .map((id) => users.find((u) => u.id === id)?.username ?? "Unknown")
    .join(", ");

  return (
    <div style={{ position: "relative", display: "inline-block" }}>
      <button
        style={{
          ...styles.reactionChip,
          ...(active ? styles.reactionChipActive : {}),
        }}
        onClick={onClick}
        onMouseEnter={() => setShowTooltip(true)}
        onMouseLeave={() => setShowTooltip(false)}
      >
        {customEmoji ? (
          <img
            {...fixedImageVariantAttrs(customEmoji.imageUrl, 16, [64])}
            alt={`:${customEmoji.name}:`}
            style={styles.reactionEmojiImage}
            loading="lazy"
            decoding="async"
          />
        ) : (
          <span>{reaction.emoji}</span>
        )}
        <span style={styles.reactionCount}>{reaction.count}</span>
      </button>
      {showTooltip && (
        <div style={styles.reactionTooltip}>{names}</div>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  unreadSeparator: { display: "flex", alignItems: "center", gap: "var(--space-2)", margin: "var(--space-1) 0" },
  unreadLine: { flex: 1, height: 1, background: "var(--danger)" },
  unreadLabel: { color: "var(--danger)", fontSize: "var(--font-size-2xs)", fontWeight: 600, textTransform: "uppercase" as const, flexShrink: 0 },
  message: { display: "flex", alignItems: "flex-start", gap: 8, lineHeight: 1.4, padding: "4px 8px", borderRadius: 4, margin: "0 -8px" },
  mentionHighlight: { background: "var(--state-selected)" },
  messageBody: { minWidth: 0, flex: 1 },
  messageHeader: { display: "flex", alignItems: "baseline", gap: 6 },
  username: { fontWeight: 600, cursor: "pointer" },
  timestamp: { color: "var(--text-secondary)", fontSize: "var(--font-size-xs)" },
  hoverActions: { position: "absolute" as const, top: -16, right: 8, gap: 0, background: "var(--bg-secondary)", border: "1px solid var(--border)", borderRadius: 6, overflow: "hidden" },
  actionBtn: { padding: "6px 8px", display: "flex", alignItems: "center" },
  pickerWrap: { position: "absolute" as const, right: 0, bottom: "100%", zIndex: 100, marginBottom: 4 },
  pickerPanel: {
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
    textTransform: "uppercase" as const,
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
    objectFit: "contain" as const,
  },
  reactionsRow: { display: "flex", flexWrap: "wrap" as const, gap: 4, marginTop: 4 },
  reactionChip: { display: "inline-flex", alignItems: "center", gap: 4, padding: "2px 8px", borderRadius: 12, border: "1px solid var(--border)", background: "var(--bg-tertiary)", cursor: "pointer", fontSize: "var(--font-size-sm)", color: "var(--text-primary)", lineHeight: 1.4 },
  reactionChipActive: { borderColor: "var(--accent)", background: "var(--state-accent-soft)" },
  reactionEmojiImage: { width: 16, height: 16, objectFit: "contain" as const },
  reactionCount: { fontSize: "var(--font-size-xs)", color: "var(--text-secondary)" },
  reactionTooltip: { position: "absolute" as const, bottom: "100%", left: "50%", transform: "translateX(-50%)", background: "var(--bg-primary)", border: "1px solid var(--border)", borderRadius: 4, padding: "4px 8px", fontSize: "var(--font-size-xs)", color: "var(--text-primary)", whiteSpace: "nowrap" as const, zIndex: 101, marginBottom: 4, pointerEvents: "none" as const },
};
