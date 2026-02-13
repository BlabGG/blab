import type { Conversation, User } from "../types";
import Avatar from "./Avatar";

interface Props {
  conversation: Conversation;
  currentUserId: string;
  isActive: boolean;
  hasUnread?: boolean;
  mentionCount?: number;
  onClick: () => void;
}

export default function DMItem({ conversation, currentUserId, isActive, hasUnread, mentionCount, onClick }: Props) {
  const other = conversation.members.find((m) => m.id !== currentUserId) ?? conversation.members[0];

  return (
    <button onClick={onClick} style={{ ...styles.item, background: isActive ? "var(--bg-tertiary)" : "transparent" }}>
      <Avatar user={other} size={24} />
      <span style={styles.name}>{other.username}</span>
      {!isActive && mentionCount && mentionCount > 0 ? (
        <span style={styles.mentionBadge}>{mentionCount}</span>
      ) : hasUnread && !isActive ? (
        <span style={styles.unreadDot} />
      ) : null}
    </button>
  );
}

const styles: Record<string, React.CSSProperties> = {
  item: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    width: "100%",
    padding: "8px 12px",
    borderRadius: 6,
    color: "var(--text-primary)",
    textAlign: "left",
    fontSize: 14,
    cursor: "pointer",
  },
  name: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    flex: 1,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: "50%",
    background: "var(--danger)",
    flexShrink: 0,
  },
  mentionBadge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    background: "var(--danger)",
    color: "white",
    fontSize: 11,
    fontWeight: 700,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "0 5px",
    flexShrink: 0,
    lineHeight: 1,
  },
};
