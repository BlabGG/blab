import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import type { User, Role } from "../types";
import Avatar from "./Avatar";
import { getUserDisplayRole } from "../utils/roleDisplay";
import { PaperAirplaneIcon } from "@heroicons/react/24/solid";

interface MentionSuggestion {
  type: "user" | "role";
  id: string;
  label: string;
  color?: string;
  icon?: string;
  user?: User;
}

interface Props {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  users: User[];
  roles?: Role[];
  placeholder?: string;
  disabled?: boolean;
  sending?: boolean;
}

function getCursorOffset(el: HTMLElement): number {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return 0;
  const range = sel.getRangeAt(0);
  const preRange = document.createRange();
  preRange.selectNodeContents(el);
  preRange.setEnd(range.startContainer, range.startOffset);
  return preRange.toString().length;
}

function setCursorOffset(el: HTMLElement, offset: number) {
  const sel = window.getSelection();
  if (!sel) return;
  let remaining = offset;
  const range = document.createRange();

  function walk(node: Node): boolean {
    if (node.nodeType === Node.TEXT_NODE) {
      const len = (node.textContent ?? "").length;
      if (remaining <= len) {
        range.setStart(node, remaining);
        range.collapse(true);
        return true;
      }
      remaining -= len;
    } else if (node.nodeName === "BR") {
      if (remaining === 0) {
        const parent = node.parentNode!;
        const index = Array.from(parent.childNodes).indexOf(node as ChildNode);
        range.setStart(parent, index + 1);
        range.collapse(true);
        return true;
      }
      remaining -= 1;
    } else {
      for (const child of Array.from(node.childNodes)) {
        if (walk(child)) return true;
      }
    }
    return false;
  }

  if (!walk(el)) {
    // Place cursor at end
    range.selectNodeContents(el);
    range.collapse(false);
  }
  sel.removeAllRanges();
  sel.addRange(range);
}

function getDOMText(el: HTMLElement): string {
  let text = "";
  for (const node of Array.from(el.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE) {
      text += node.textContent ?? "";
    } else if (node.nodeName === "BR") {
      text += "\n";
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      text += getDOMText(node as HTMLElement);
    }
  }
  return text;
}

function setDOMContent(el: HTMLElement, text: string) {
  el.innerHTML = "";
  if (!text) return;
  const parts = text.split("\n");
  for (let i = 0; i < parts.length; i++) {
    if (i > 0) el.appendChild(document.createElement("br"));
    if (parts[i]) el.appendChild(document.createTextNode(parts[i]));
  }
}

export default function MentionAutocomplete({
  value,
  onChange,
  onSubmit,
  users,
  roles = [],
  placeholder,
  disabled,
  sending,
}: Props) {
  const editorRef = useRef<HTMLDivElement>(null);
  const composingRef = useRef(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [mentionQuery, setMentionQuery] = useState("");
  const [mentionStart, setMentionStart] = useState(-1);
  const [focused, setFocused] = useState(false);
  const [sendBtnHovered, setSendBtnHovered] = useState(false);

  const suggestions: MentionSuggestion[] = useMemo(() => {
    const q = mentionQuery.toLowerCase();
    const userItems: MentionSuggestion[] = users
      .filter((u) => u.username.toLowerCase().startsWith(q))
      .map((u) => {
        const display = getUserDisplayRole(u);
        return { type: "user", id: u.id, label: u.username, color: display.color, icon: display.icon, user: u };
      });
    const roleItems: MentionSuggestion[] = roles
      .filter((r) => r.mentionable && r.name.toLowerCase().startsWith(q))
      .map((r) => ({ type: "role", id: r.id, label: r.name, color: r.color || undefined, icon: r.icon || undefined }));
    return [...userItems, ...roleItems];
  }, [users, roles, mentionQuery]);

  const checkForMention = useCallback(() => {
    const el = editorRef.current;
    if (!el) return;

    const cursorPos = getCursorOffset(el);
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

  // Sync React value → DOM when value changes externally (e.g. clearing on send, mention insertion)
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    const domText = getDOMText(el).replace(/\n$/, "");
    if (domText !== value) {
      const hadFocus = document.activeElement === el;
      setDOMContent(el, value);
      if (hadFocus) {
        // Place cursor at end after external update
        setCursorOffset(el, value.length);
      }
    }
  }, [value]);

  // Auto-resize editor up to 30vh, then scroll
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    el.style.height = "auto";
    const maxHeight =
      (window.visualViewport?.height ?? window.innerHeight) * 0.3;
    if (el.scrollHeight > maxHeight) {
      el.style.height = maxHeight + "px";
      el.style.overflowY = "auto";
    } else {
      el.style.height = el.scrollHeight + "px";
      el.style.overflowY = "hidden";
    }
  }, [value]);

  const syncFromDOM = useCallback(() => {
    const el = editorRef.current;
    if (!el || composingRef.current) return;
    let text = getDOMText(el).replace(/\n$/, "");
    if (text.length > 2000) {
      text = text.slice(0, 2000);
      const cursor = Math.min(getCursorOffset(el), 2000);
      setDOMContent(el, text);
      setCursorOffset(el, cursor);
    }
    // Ensure :empty matches when text is cleared
    if (!text && el.innerHTML !== "") {
      el.innerHTML = "";
    }
    onChange(text);
  }, [onChange]);

  const insertMention = (username: string) => {
    if (mentionStart < 0) return;
    const before = value.slice(0, mentionStart);
    const el = editorRef.current;
    const cursorPos = el ? getCursorOffset(el) : value.length;
    const after = value.slice(cursorPos);
    const newValue = before + "@" + username + " " + after;
    onChange(newValue);
    setShowDropdown(false);

    // Restore cursor position after React re-renders
    const newCursorPos = before.length + 1 + username.length + 1;
    requestAnimationFrame(() => {
      const el = editorRef.current;
      if (!el) return;
      setDOMContent(el, newValue);
      setCursorOffset(el, newCursorPos);
      el.focus();
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (showDropdown && suggestions.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIndex((i) => (i + 1) % suggestions.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIndex(
          (i) => (i - 1 + suggestions.length) % suggestions.length
        );
        return;
      }
      if (e.key === "Tab" || e.key === "Enter") {
        e.preventDefault();
        insertMention(suggestions[selectedIndex].label);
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

    // Shift+Enter inserts a line break
    if (e.key === "Enter" && e.shiftKey) {
      e.preventDefault();
      document.execCommand("insertLineBreak");
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const text = e.clipboardData.getData("text/plain");
    document.execCommand("insertText", false, text);
  };

  return (
    <div style={styles.outer}>
      {showDropdown && suggestions.length > 0 && (
        <div style={styles.dropdown}>
          {suggestions.slice(0, 8).map((s, i) => (
            <div
              key={`${s.type}-${s.id}`}
              style={{
                ...styles.dropdownItem,
                background:
                  i === selectedIndex ? "var(--bg-tertiary)" : "transparent",
              }}
              onMouseDown={(e) => {
                e.preventDefault();
                insertMention(s.label);
              }}
              onMouseEnter={() => setSelectedIndex(i)}
            >
              {s.user ? (
                <Avatar user={s.user} size={24} />
              ) : (
                <span style={{ ...styles.roleDot, background: s.color || "var(--text-muted)" }} />
              )}
              <span style={{ ...styles.dropdownUsername, ...(s.color ? { color: s.color } : {}) }}>
                {s.icon ? `${s.icon} ` : ""}{s.type === "role" ? `@${s.label}` : s.label}
              </span>
            </div>
          ))}
        </div>
      )}
      <div
        style={{
          ...styles.inputContainer,
          borderColor: focused ? "var(--accent)" : "var(--border)",
          boxShadow: focused ? "0 0 0 3px var(--focus-ring)" : "none",
        }}
        onClick={() => editorRef.current?.focus()}
      >
        <div
          className="no-inner-focus-ring"
          ref={editorRef}
          contentEditable={!disabled}
          role="textbox"
          aria-multiline="true"
          data-placeholder={placeholder}
          onInput={syncFromDOM}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onCompositionStart={() => {
            composingRef.current = true;
          }}
          onCompositionEnd={() => {
            composingRef.current = false;
            syncFromDOM();
          }}
          style={styles.editor}
        />
        <button
          type="submit"
          disabled={!value.trim() || sending}
          aria-label="Send message"
          style={{
            ...styles.sendBtn,
            filter:
              sendBtnHovered && value.trim() ? "brightness(0.8)" : "none",
            opacity: !value.trim() || sending ? 0.7 : 1,
            transition: "filter 0.15s ease, opacity 0.15s ease",
          }}
          onMouseDown={(e) => e.preventDefault()}
          onMouseEnter={() => setSendBtnHovered(true)}
          onMouseLeave={() => setSendBtnHovered(false)}
        >
          <PaperAirplaneIcon style={{ width: 18, height: 18 }} />
        </button>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  outer: {
    position: "relative",
    flex: 1,
    minWidth: 0,
  },
  inputContainer: {
    display: "flex",
    alignItems: "center",
    background: "var(--surface-1)",
    border: "1px solid var(--border)",
    borderRadius: "var(--radius-md)",
    padding: "0 4px 0 0",
    cursor: "text",
    transition: "border-color 0.18s ease, box-shadow 0.18s ease",
  },
  editor: {
    flex: 1,
    minWidth: 0,
    padding: "11px 14px",
    fontSize: 15,
    overflowY: "hidden",
    lineHeight: 1.45,
    boxSizing: "border-box",
    background: "transparent",
    border: "none",
    color: "inherit",
    outline: "none",
    fontFamily: "inherit",
    whiteSpace: "pre-wrap",
    wordBreak: "break-word",
    WebkitUserModify: "read-write-plaintext-only",
  } as React.CSSProperties,
  sendBtn: {
    background: "var(--accent)",
    color: "white",
    padding: "8px",
    fontWeight: 600,
    fontSize: 14,
    flexShrink: 0,
    borderRadius: "var(--radius-sm)",
    border: "none",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  dropdown: {
    position: "absolute",
    bottom: "100%",
    left: 0,
    right: 0,
    background: "var(--surface-overlay)",
    border: "1px solid var(--border-strong)",
    borderRadius: "var(--radius-md)",
    marginBottom: 4,
    padding: "4px 0",
    maxHeight: 240,
    overflowY: "auto",
    zIndex: 50,
    boxShadow: "var(--shadow-2)",
  },
  dropdownItem: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "9px 12px",
    cursor: "pointer",
    color: "var(--text-normal)",
  },
  dropdownUsername: {
    fontSize: 14,
    fontWeight: 550,
  },
  roleDot: {
    width: 24,
    height: 24,
    borderRadius: "50%",
    flexShrink: 0,
  },
};
