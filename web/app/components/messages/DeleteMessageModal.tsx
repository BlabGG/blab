import { useEffect } from "react";
import type { Message, User } from "../../types";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { modalOverlay, modalCard, secondaryButton, dangerButton } from "../../styles/shared";
import Avatar from "../shared/Avatar";
import RoleIcon from "../shared/RoleIcon";
import { useServerStore } from "../../stores/serverStore";
import { getUserDisplayRole } from "../../utils/roleDisplay";

interface Props {
  message: Message;
  sender?: User;
  onConfirm: () => void;
  onClose: () => void;
}

export default function DeleteMessageModal({ message, sender, onConfirm, onClose }: Props) {
  const emojis = useServerStore((s) => s.emojis);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [onClose]);

  const senderDisplay = sender ? getUserDisplayRole(sender) : {};

  return (
    <div style={modalOverlay} onClick={onClose}>
      <div style={{ ...modalCard, width: "var(--modal-width-md)" }} onClick={(e) => e.stopPropagation()}>
        <div style={styles.header}>
          <h2 style={styles.title}>Delete Message</h2>
          <button style={styles.closeBtn} onClick={onClose} aria-label="Close">
            <XMarkIcon style={{ width: 20, height: 20 }} />
          </button>
        </div>
        <p style={styles.subtitle}>Are you sure you want to delete this message?</p>
        <div style={styles.preview}>
          {sender && <Avatar user={sender} size={32} decorative />}
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={styles.previewHeader}>
              <span style={{ ...styles.username, ...(senderDisplay.color ? { color: senderDisplay.color } : {}) }}>
                {message.username}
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
                {new Date(message.createdAt).toLocaleTimeString()}
              </span>
            </div>
            <p style={styles.content}>{message.content}</p>
          </div>
        </div>
        <p style={styles.protip}>
          Hold shift to skip delete confirmation in the future.
        </p>
        <div style={styles.buttons}>
          <button style={{ ...secondaryButton, flex: 1 }} onClick={onClose}>Cancel</button>
          <button style={{ ...dangerButton, flex: 1 }} onClick={onConfirm}>Delete</button>
        </div>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  header: { display: "flex", alignItems: "center", justifyContent: "space-between" },
  title: { fontSize: "var(--font-size-xl)", fontWeight: 700, color: "var(--text-strong)", margin: 0 },
  closeBtn: { background: "none", border: "none", color: "var(--text-muted)", cursor: "pointer", padding: "var(--space-1)", display: "flex" },
  subtitle: { color: "var(--text-secondary)", fontSize: "var(--font-size-md)", margin: "var(--space-2) 0 var(--space-4)" },
  preview: { display: "flex", gap: 8, alignItems: "flex-start", background: "var(--surface-0)", border: "1px solid var(--border)", borderRadius: "var(--radius-sm)", padding: "var(--space-3)" },
  previewHeader: { display: "flex", alignItems: "baseline", gap: 6 },
  username: { fontWeight: 600, color: "var(--text-strong)" },
  inlineRoleIcon: { marginLeft: 4 },
  timestamp: { color: "var(--text-secondary)", fontSize: "var(--font-size-xs)" },
  content: { margin: "2px 0 0", color: "var(--text-primary)", fontSize: "var(--font-size-md)", whiteSpace: "pre-wrap" as const, wordBreak: "break-word" as const },
  protip: { color: "var(--text-muted)", fontSize: "var(--font-size-xs)", margin: "var(--space-4) 0" },
  buttons: { display: "flex", gap: "var(--space-3)" },
};
