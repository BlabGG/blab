import { lazy, memo, Suspense, useMemo, useState, useRef, useEffect } from "react";
import type { Message, Reaction, User, Role, Room, Emoji } from "../../types";
import { FaceSmileIcon, TrashIcon } from "@heroicons/react/24/outline";
import Avatar from "../shared/Avatar";
import RoleIcon from "../shared/RoleIcon";
import { getUserDisplayRole } from "../../utils/roleDisplay";
import { parseCustomEmojiToken } from "../../utils/customEmoji";
import { fixedImageVariantAttrs } from "../../utils/imageVariants";

const EmojiReactionPicker = lazy(() => import("./EmojiReactionPicker"));
const loadMessageContent = () => import("./MessageContent");
const MessageContent = lazy(loadMessageContent);

export function preloadMessageContent() {
  void loadMessageContent();
}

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

const MessageItem = memo(function MessageItem({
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

  const emojiByName = useMemo(() => new Map(emojis.map((e) => [e.name, e])), [emojis]);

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
        {sender && <Avatar user={sender} size={32} decorative />}
        <div style={styles.messageBody}>
          <div style={styles.messageHeader}>
            <span
              style={{ ...styles.username, ...(senderDisplay.color ? { color: senderDisplay.color } : {}) }}
              onClick={(e) => {
                if (sender) onUsernameClick(e, sender);
              }}
            >
              {msg.username}
              {senderDisplay.icon && (
                <RoleIcon
                  icon={senderDisplay.icon}
                  emojis={emojis}
                  size={14}
                  style={styles.inlineRoleIcon}
                />
              )}
            </span>
            <span style={styles.timestamp}>
              {new Date(msg.createdAt).toLocaleTimeString()}
            </span>
          </div>
          <Suspense fallback={<MessageContentFallback content={msg.content} />}>
            <MessageContent
              content={msg.content}
              users={users}
              roles={roles}
              emojis={emojis}
              rooms={rooms}
              attachments={msg.attachments}
              currentUserId={currentUserId}
              onSendMessage={onSendMessage}
              onChannelClick={onChannelClick}
            />
          </Suspense>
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
          <Suspense fallback={<div style={styles.pickerLoading}>Loading reactions...</div>}>
            <EmojiReactionPicker
              emojis={emojis}
              onSelect={(emoji) => {
                onToggleReaction(msg.id, emoji);
                setPickerOpen(false);
              }}
            />
          </Suspense>
        </div>
      )}
    </div>
  );
});

export default MessageItem;

function MessageContentFallback({ content }: { content: string }) {
  const lines = content.split("\n");
  return (
    <div className="message-content" style={styles.messageContentFallbackWrapper}>
      <div style={styles.messageContentFallbackText}>
        {lines.map((line, index) => (
          <p key={index} style={styles.messageContentFallbackParagraph}>
            {line || "\u00a0"}
          </p>
        ))}
      </div>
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
  inlineRoleIcon: { marginLeft: 4 },
  timestamp: { color: "var(--text-secondary)", fontSize: "var(--font-size-xs)" },
  messageContentFallbackWrapper: { marginTop: "2px", wordBreak: "break-word" },
  messageContentFallbackText: { wordBreak: "break-word", whiteSpace: "pre-wrap" },
  messageContentFallbackParagraph: { margin: "0 0 4px 0", color: "var(--text-normal)" },
  hoverActions: { position: "absolute" as const, top: -16, right: 8, gap: 0, background: "var(--bg-secondary)", border: "1px solid var(--border)", borderRadius: 6, overflow: "hidden" },
  actionBtn: { padding: "6px 8px", display: "flex", alignItems: "center" },
  pickerWrap: { position: "absolute" as const, right: 0, bottom: "100%", zIndex: 100, marginBottom: 4 },
  pickerLoading: {
    width: 320,
    padding: "var(--space-4)",
    border: "1px solid var(--border)",
    borderRadius: "var(--radius-sm)",
    background: "var(--surface-overlay)",
    fontSize: "var(--font-size-xs)",
    color: "var(--text-muted)",
  },
  reactionsRow: { display: "flex", flexWrap: "wrap" as const, gap: 4, marginTop: 4 },
  reactionChip: { display: "inline-flex", alignItems: "center", gap: 4, padding: "2px 8px", borderRadius: 12, border: "1px solid var(--border)", background: "var(--bg-tertiary)", cursor: "pointer", fontSize: "var(--font-size-sm)", color: "var(--text-primary)", lineHeight: 1.4 },
  reactionChipActive: { borderColor: "var(--accent)", background: "var(--state-accent-soft)" },
  reactionEmojiImage: { width: 16, height: 16, objectFit: "contain" as const },
  reactionCount: { fontSize: "var(--font-size-xs)", color: "var(--text-secondary)" },
  reactionTooltip: { position: "absolute" as const, bottom: "100%", left: "50%", transform: "translateX(-50%)", background: "var(--bg-primary)", border: "1px solid var(--border)", borderRadius: 4, padding: "4px 8px", fontSize: "var(--font-size-xs)", color: "var(--text-primary)", whiteSpace: "nowrap" as const, zIndex: 101, marginBottom: 4, pointerEvents: "none" as const },
};
