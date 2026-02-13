import { useState, useRef, useEffect, useCallback } from "react";
import type { User } from "../types";
import Avatar from "./Avatar";

interface Props {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  users: User[];
  placeholder?: string;
  disabled?: boolean;
}

export default function MentionAutocomplete({
  value,
  onChange,
  onSubmit,
  users,
  placeholder,
  disabled,
}: Props) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [showDropdown, setShowDropdown] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [mentionQuery, setMentionQuery] = useState("");
  const [mentionStart, setMentionStart] = useState(-1);

  const filteredUsers = users.filter((u) =>
    u.username.toLowerCase().startsWith(mentionQuery.toLowerCase())
  );

  const checkForMention = useCallback(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;

    const cursorPos = textarea.selectionStart;
    const textBefore = value.slice(0, cursorPos);

    // Find the last @ that starts a mention (preceded by start-of-string or whitespace)
    const match = textBefore.match(/(?:^|\s)@(\w*)$/);
    if (match) {
      const query = match[1];
      const atIndex = textBefore.lastIndexOf("@" + query);
      setMentionQuery(query);
      setMentionStart(atIndex);
      setShowDropdown(true);
      setSelectedIndex(0);
    } else {
      setShowDropdown(false);
    }
  }, [value]);

  useEffect(() => {
    checkForMention();
  }, [value, checkForMention]);

  const insertMention = (username: string) => {
    if (mentionStart < 0) return;
    const before = value.slice(0, mentionStart);
    const cursorPos = textareaRef.current?.selectionStart ?? value.length;
    const after = value.slice(cursorPos);
    const newValue = before + "@" + username + " " + after;
    onChange(newValue);
    setShowDropdown(false);

    // Restore cursor position after React re-renders
    const newCursorPos = before.length + 1 + username.length + 1;
    requestAnimationFrame(() => {
      textareaRef.current?.setSelectionRange(newCursorPos, newCursorPos);
      textareaRef.current?.focus();
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (showDropdown && filteredUsers.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIndex((i) => (i + 1) % filteredUsers.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIndex((i) => (i - 1 + filteredUsers.length) % filteredUsers.length);
        return;
      }
      if (e.key === "Tab" || e.key === "Enter") {
        e.preventDefault();
        insertMention(filteredUsers[selectedIndex].username);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setShowDropdown(false);
        return;
      }
    }

    // Enter without Shift sends the message
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      onSubmit();
    }
  };

  return (
    <div style={styles.wrapper}>
      {showDropdown && filteredUsers.length > 0 && (
        <div style={styles.dropdown}>
          {filteredUsers.slice(0, 8).map((user, i) => (
            <div
              key={user.id}
              style={{
                ...styles.dropdownItem,
                background:
                  i === selectedIndex ? "var(--bg-tertiary)" : "transparent",
              }}
              onMouseDown={(e) => {
                e.preventDefault();
                insertMention(user.username);
              }}
              onMouseEnter={() => setSelectedIndex(i)}
            >
              <Avatar user={user} size={24} />
              <span style={styles.dropdownUsername}>{user.username}</span>
            </div>
          ))}
        </div>
      )}
      <textarea
        ref={textareaRef}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        maxLength={2000}
        disabled={disabled}
        rows={1}
        style={styles.textarea}
      />
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  wrapper: {
    position: "relative",
    flex: 1,
    minWidth: 0,
  },
  textarea: {
    width: "100%",
    padding: "10px 14px",
    fontSize: 14,
    resize: "none",
    overflow: "hidden",
    lineHeight: 1.4,
    boxSizing: "border-box",
  },
  dropdown: {
    position: "absolute",
    bottom: "100%",
    left: 0,
    right: 0,
    background: "var(--bg-secondary)",
    border: "1px solid var(--border)",
    borderRadius: 8,
    marginBottom: 4,
    padding: "4px 0",
    maxHeight: 240,
    overflowY: "auto",
    zIndex: 50,
    boxShadow: "0 -4px 16px rgba(0,0,0,0.2)",
  },
  dropdownItem: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "8px 12px",
    cursor: "pointer",
  },
  dropdownUsername: {
    fontSize: 14,
    fontWeight: 500,
  },
};
