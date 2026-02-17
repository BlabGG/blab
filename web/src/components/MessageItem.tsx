import { useState, useRef, useEffect } from "react";
import type { Message, Reaction, User, Role } from "../types";
import { FaceSmileIcon, TrashIcon } from "@heroicons/react/24/outline";
import EmojiPicker, { Theme } from "emoji-picker-react";
import MessageContent from "./MessageContent";
import Avatar from "./Avatar";
import { getUserDisplayRole } from "../utils/roleDisplay";

interface Props {
  msg: Message;
  sender?: User;
  currentUserId: string;
  showUnreadSeparator: boolean;
  users: User[];
  roles?: Role[];
  canManageMessages?: boolean;
  onToggleReaction: (messageId: string, emoji: string) => void;
  onUsernameClick: (e: React.MouseEvent, user: User) => void;
  onDeleteMessage?: (messageId: string) => void;
}

export default function MessageItem({
  msg, sender, currentUserId, showUnreadSeparator, users,
  roles, canManageMessages,
  onToggleReaction, onUsernameClick, onDeleteMessage,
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
              {senderDisplay.icon ? `${senderDisplay.icon} ` : ""}{msg.username}
            </span>
            <span style={styles.timestamp}>
              {new Date(msg.createdAt).toLocaleTimeString()}
            </span>
          </div>
          <MessageContent content={msg.content} users={users} roles={roles} />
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
  unreadSeparator: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    margin: "4px 0",
  },
  unreadLine: {
    flex: 1,
    height: 1,
    background: "var(--danger)",
  },
  unreadLabel: {
    color: "var(--danger)",
    fontSize: 11,
    fontWeight: 600,
    textTransform: "uppercase" as const,
    flexShrink: 0,
  },
  message: {
    display: "flex",
    alignItems: "flex-start",
    gap: 8,
    lineHeight: 1.4,
    padding: "4px 8px",
    borderRadius: 4,
    margin: "0 -8px",
  },
  mentionHighlight: {
    background: "rgba(124, 58, 237, 0.08)",
  },
  messageHovered: {
    background: "rgba(255,255,255,0.02)",
  },
  messageBody: {
    minWidth: 0,
    flex: 1,
  },
  messageHeader: {
    display: "flex",
    alignItems: "baseline",
    gap: 6,
  },
  username: {
    fontWeight: 600,
    cursor: "pointer",
  },
  timestamp: {
    color: "var(--text-secondary)",
    fontSize: 12,
  },
  hoverActions: {
    position: "absolute" as const,
    top: 2,
    right: 2,
    display: "flex",
    gap: 2,
  },
  reactionBtn: {
    background: "var(--bg-tertiary)",
    border: "1px solid var(--border)",
    borderRadius: 4,
    color: "var(--text-secondary)",
    cursor: "pointer",
    padding: "2px 4px",
    display: "flex",
    alignItems: "center",
  },
  pickerWrap: {
    position: "absolute" as const,
    right: 0,
    bottom: "100%",
    zIndex: 100,
    marginBottom: 4,
  },
  reactionsRow: {
    display: "flex",
    flexWrap: "wrap" as const,
    gap: 4,
    marginTop: 4,
  },
  reactionChip: {
    display: "inline-flex",
    alignItems: "center",
    gap: 4,
    padding: "2px 8px",
    borderRadius: 12,
    border: "1px solid var(--border)",
    background: "var(--bg-tertiary)",
    cursor: "pointer",
    fontSize: 13,
    color: "var(--text-primary)",
    lineHeight: 1.4,
  },
  reactionChipActive: {
    borderColor: "var(--accent)",
    background: "rgba(124, 58, 237, 0.12)",
  },
  reactionCount: {
    fontSize: 12,
    color: "var(--text-secondary)",
  },
  reactionTooltip: {
    position: "absolute" as const,
    bottom: "100%",
    left: "50%",
    transform: "translateX(-50%)",
    background: "var(--bg-primary)",
    border: "1px solid var(--border)",
    borderRadius: 4,
    padding: "4px 8px",
    fontSize: 12,
    color: "var(--text-primary)",
    whiteSpace: "nowrap" as const,
    zIndex: 101,
    marginBottom: 4,
    pointerEvents: "none" as const,
  },
};
