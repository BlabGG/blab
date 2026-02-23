import { useState, useRef, useEffect } from "react";
import type { Message, Reaction, User, Role, Room } from "../../types";
import { FaceSmileIcon, TrashIcon } from "@heroicons/react/24/outline";
import EmojiPicker, { Theme } from "emoji-picker-react";
import MessageContent from "./MessageContent";
import Avatar from "../shared/Avatar";
import { getUserDisplayRole } from "../../utils/roleDisplay";

interface Props {
  msg: Message;
  sender?: User;
  currentUserId: string;
  showUnreadSeparator: boolean;
  users: User[];
  roles?: Role[];
  rooms?: Room[];
  canManageMessages?: boolean;
  onToggleReaction: (messageId: string, emoji: string) => void;
  onUsernameClick: (e: React.MouseEvent, user: User) => void;
  onDeleteMessage?: (messageId: string) => void;
  onSendMessage?: (user: User) => void;
  onChannelClick?: (roomId: string) => void;
}

export default function MessageItem({
  msg, sender, currentUserId, showUnreadSeparator, users,
  roles, rooms, canManageMessages,
  onToggleReaction, onUsernameClick, onDeleteMessage, onSendMessage, onChannelClick,
}: Props) {
  const senderDisplay = sender ? getUserDisplayRole(sender) : {};
  const canDelete = msg.userId === currentUserId || canManageMessages;
  const [hovered, setHovered] = useState(false);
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

  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => { if (!pickerOpen) setHovered(false); }}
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
        style={{
          ...styles.message,
          ...(msg.mentions?.includes(currentUserId) ? styles.mentionHighlight : {}),
          ...(hovered ? styles.messageHovered : {}),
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
          <MessageContent content={msg.content} users={users} roles={roles} rooms={rooms} currentUserId={currentUserId} onSendMessage={onSendMessage} onChannelClick={onChannelClick} />
          {msg.reactions && msg.reactions.length > 0 && (
            <div style={styles.reactionsRow}>
              {msg.reactions.map((r) => (
                <ReactionChip
                  key={r.emoji}
                  reaction={r}
                  active={r.userIds.includes(currentUserId)}
                  users={users}
                  onClick={() => onToggleReaction(msg.id, r.emoji)}
                />
              ))}
            </div>
          )}
        </div>
        {hovered && (
          <div style={styles.hoverActions}>
            {canDelete && onDeleteMessage && (
              <button
                style={styles.reactionBtn}
                onClick={() => onDeleteMessage(msg.id)}
                aria-label="Delete message"
              >
                <TrashIcon style={{ width: 18, height: 18 }} />
              </button>
            )}
            <button
              style={styles.reactionBtn}
              onClick={() => setPickerOpen((v) => !v)}
              aria-label="Add reaction"
            >
              <FaceSmileIcon style={{ width: 18, height: 18 }} />
            </button>
          </div>
        )}
      </div>
      {pickerOpen && (
        <div ref={pickerRef} style={styles.pickerWrap}>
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
      )}
    </div>
  );
}

function ReactionChip({ reaction, active, users, onClick }: {
  reaction: Reaction;
  active: boolean;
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
        <span>{reaction.emoji}</span>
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
  messageHovered: { background: "var(--state-surface-hover)" },
  messageBody: { minWidth: 0, flex: 1 },
  messageHeader: { display: "flex", alignItems: "baseline", gap: 6 },
  username: { fontWeight: 600, cursor: "pointer" },
  timestamp: { color: "var(--text-secondary)", fontSize: "var(--font-size-xs)" },
  hoverActions: { position: "absolute" as const, top: 2, right: 2, display: "flex", gap: 2 },
  reactionBtn: { background: "var(--bg-tertiary)", border: "1px solid var(--border)", borderRadius: 4, color: "var(--text-secondary)", cursor: "pointer", padding: "2px 4px", display: "flex", alignItems: "center", transition: "background var(--motion-fast) var(--ease-standard), border-color var(--motion-fast) var(--ease-standard), color var(--motion-fast) var(--ease-standard)" },
  pickerWrap: { position: "absolute" as const, right: 0, bottom: "100%", zIndex: 100, marginBottom: 4 },
  reactionsRow: { display: "flex", flexWrap: "wrap" as const, gap: 4, marginTop: 4 },
  reactionChip: { display: "inline-flex", alignItems: "center", gap: 4, padding: "2px 8px", borderRadius: 12, border: "1px solid var(--border)", background: "var(--bg-tertiary)", cursor: "pointer", fontSize: "var(--font-size-sm)", color: "var(--text-primary)", lineHeight: 1.4 },
  reactionChipActive: { borderColor: "var(--accent)", background: "var(--state-accent-soft)" },
  reactionCount: { fontSize: "var(--font-size-xs)", color: "var(--text-secondary)" },
  reactionTooltip: { position: "absolute" as const, bottom: "100%", left: "50%", transform: "translateX(-50%)", background: "var(--bg-primary)", border: "1px solid var(--border)", borderRadius: 4, padding: "4px 8px", fontSize: "var(--font-size-xs)", color: "var(--text-primary)", whiteSpace: "nowrap" as const, zIndex: 101, marginBottom: 4, pointerEvents: "none" as const },
};
