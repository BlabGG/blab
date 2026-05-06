import type { Conversation } from "../../types";
import { UsersIcon } from "@heroicons/react/24/outline";
import Avatar from "../shared/Avatar";

interface Props {
  conversation: Conversation;
  currentUserId: string;
  isActive: boolean;
  hasUnread?: boolean;
  mentionCount?: number;
  onClick: () => void;
}

export default function DMItem({ conversation, currentUserId, isActive, hasUnread, mentionCount, onClick }: Props) {
  const others = conversation.members.filter((m) => m.id !== currentUserId);
  const isGroup = others.length > 1;

  return (
    <button
      className="ui-list-item"
      onClick={onClick}
      aria-label={`Open direct message ${isGroup ? "group" : "with " + (others[0] ?? conversation.members[0]).username}`}
      style={{
        ...styles.item,
        background: isActive ? "var(--surface-3)" : "transparent",
        color: isActive ? "var(--text-strong)" : "var(--text-normal)",
      }}
    >
      {isGroup ? (
        <span style={styles.groupIcon}>
          <UsersIcon style={{ width: 16, height: 16 }} />
        </span>
      ) : (
        <Avatar user={others[0] ?? conversation.members[0]} size={24} decorative />
      )}
      <span style={styles.name}>
        {isGroup
          ? others.map((m) => m.username).join(", ")
          : (others[0] ?? conversation.members[0]).username}
      </span>
      {!isActive && mentionCount && mentionCount > 0 ? (
        <span className="ui-badge ui-badge-danger" style={styles.mentionBadge}>{mentionCount}</span>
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
    gap: 10,
    width: "100%",
    padding: "8px 10px",
    borderRadius: "var(--radius-sm)",
    color: "var(--text-normal)",
    textAlign: "left",
    fontSize: "var(--font-size-md)",
    cursor: "pointer",
    lineHeight: "var(--line-height-base)",
  },
  groupIcon: {
    width: 24,
    height: 24,
    borderRadius: "50%",
    background: "var(--accent)",
    color: "white",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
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
    background: "var(--accent)",
    flexShrink: 0,
  },
  mentionBadge: {
    flexShrink: 0,
  },
};
